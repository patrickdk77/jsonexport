/* jshint node:true */
'use strict';

/**
 * Module dependencies.
 */
const joinRows = require('../core/join-rows');
const Handler = require('./handler');
const helper = require('../core/helper');

class Parser {
  constructor(options) {
    this._options = options || {};
    this._handler = new Handler(this._options);
    // Copied, not borrowed. Parsing appends every header it discovers to `_headers`, and taking the
    // caller's array by reference meant their `['a','b']` came back as `['a','b','c','d']`. Calling
    // twice with the same array then produced different output the second time, which is why
    // callers ended up passing `headers.slice()` defensively.
    this._headers = this._options.headers ? this._options.headers.slice() : [];
    this._escape = require('../core/escape-delimiters')(
      this._options.textDelimiter,
      this._options.rowDelimiter,
      this._options.forceTextDelimiter,
      this._options.forceTextStrings
    );
  }

  /**
   * Generates a CSV file with optional headers based on the passed JSON,
   * with can be an Object or Array.
   *
   * @param {Object|Array} json
   * @param {Function} done(err,csv) - Callback function
   *      if error, returning error in call back.
   *      if csv is created successfully, returning csv output to callback.
   */
  parse(json, done, stream) {
    if (helper.isArray(json)) return done(null, this._parseArray(json, stream));
    else if (helper.isObject(json)) return done(null, this._parseObject(json));
    return done(new Error('Unable to parse the JSON object, its not an Array or Object.'));
  }

  get headers() {
    let headers = this._headers;

    if (this._options.rename && this._options.rename.length > 0)
      // Positions in the grown list, which is what `_options.headers` used to be once parsing had
      // appended to it. Reading `_headers` keeps that exact behaviour now the two are separate.
      headers = headers.map((header) => this._options.rename[this._headers.indexOf(header)] || header);
      
    if (this._options.forceTextDelimiter || this._options.forceTextStrings) {
      headers = headers.map((header) => {
        return `${this._options.textDelimiter}${header}${this._options.textDelimiter}`;
      });
    }

    if (this._options.mapHeaders)
      headers = headers.map(this._options.mapHeaders);

    return headers.join(this._options.rowDelimiter);
  }

  /**
   * Join each row and append it to `into`.
   *
   * Everything that does not change between rows is read once, and padding and gap filling happen
   * in place. The previous version allocated a `fillGaps` closure and a result array on every call,
   * and this is called once per input row, so on 200,000 rows that was 400,000 allocations to
   * produce something the caller immediately copied out of.
   */
  _checkRows(rows, into) {
    const rowDelimiter = this._options.rowDelimiter;
    const fillGaps = this._options.fillGaps;
    const width = this._headers.length;
    let lastRow = null;
    for (let row of rows) {
      for (let i = row.length; i < width; i++) row.push('');
      if (lastRow && fillGaps) {
        for (let i = 0; i < row.length; i++) {
          if (row[i] === '' || row[i] === undefined) row[i] = lastRow[i];
        }
      }
      into.push(row.join(rowDelimiter));
      lastRow = row;
    }
  }

  _parseArray(json, stream) {
    let self = this;
    this._headers = this._headers || [];
    let fileRows = [];

    // O(1) header lookup - kept in sync with _headers throughout parsing
    let headerIndexMap = new Map();
    for (let i = 0; i < this._headers.length; i++) {
      headerIndexMap.set(this._headers[i], i);
    }

    let getHeaderIndex = function(header) {
      let index = headerIndexMap.get(header);
      if (index === undefined) {
        index = self._headers.length;
        self._headers.push(header);
        headerIndexMap.set(header, index);
      }
      return index;
    };

    /*
     * Everything below is allocated once, not once per input row.
     *
     * `fillRows` used to be a function per item holding two closures, a rows array, a counter array
     * and a fresh row array. It is called once per row of input, so a 200,000 row export built
     * roughly a million closures and arrays that existed only to be thrown away, and the profile
     * showed the cost as garbage collection rather than as any one function.
     *
     * `rows` is reused and truncated between items. `_checkRows` reads it and pushes joined strings,
     * so nothing outlives the item it belongs to.
     */
    const rows = [];
    const fillTopRow = self._options.fillTopRow;
    // Only `fillTopRow` reads these counters, and maintaining them otherwise is a sparse array and
    // a write per cell for nothing.
    const emptyRowIndexByHeader = fillTopRow ? [] : null;

    const fillAndPush = (row) => {
      // Convert nulls to '' in-place - avoids allocating a mapped copy per row
      for (let i = 0; i < row.length; i++) {
        if (row[i] == null) row[i] = '';
      }
      rows.push(row);
    };
    // initialize the array with empty strings to handle 'unpopular' headers.
    // Copied from a template rather than built each time: `slice` on a packed array is a memcpy,
    // where `new Array(n).fill(null)` walks it. The template is rebuilt only when a new header
    // appears, which for most inputs is once.
    let rowTemplate = new Array(self._headers.length).fill(null);
    const newRow = () => {
      if (rowTemplate.length !== self._headers.length) {
        rowTemplate = new Array(self._headers.length).fill(null);
      }
      return rowTemplate.slice();
    };

    for (let item of json) {
      //Call checkType to list all items inside this object
      //Items are returned as a object {item: 'Prop Value, Item Name', value: 'Prop Data Value'}
      let result = self._handler.check(item, self._options.mainPathItem, item, json);

      rows.length = 0;
      if (emptyRowIndexByHeader) emptyRowIndexByHeader.length = 0;
      let currentRow = newRow();

      for (let element of result) {
        let elementHeaderIndex = getHeaderIndex(element.item);
        if (currentRow[elementHeaderIndex] != undefined) {
          fillAndPush(currentRow);
          currentRow = newRow();
        }
        if (fillTopRow) {
          emptyRowIndexByHeader[elementHeaderIndex] = emptyRowIndexByHeader[elementHeaderIndex] || 0;
          // make sure there isn't a empty row for this header
          if (emptyRowIndexByHeader[elementHeaderIndex] < rows.length) {
            rows[emptyRowIndexByHeader[elementHeaderIndex]][elementHeaderIndex] = self._escape(element.value);
            emptyRowIndexByHeader[elementHeaderIndex] += 1;
            continue;
          }
          emptyRowIndexByHeader[elementHeaderIndex] += 1;
        }
        currentRow[elementHeaderIndex] = self._escape(element.value);
      }
      // push last row
      if (currentRow.length > 0) {
        fillAndPush(currentRow);
      }
      self._checkRows(rows, fileRows);
    }

    if (!stream && self._options.includeHeaders) {
      //Add the headers to the first line
      fileRows.unshift(this.headers);
    }

    return joinRows(fileRows, self._options.endOfLine);
  }

  _parseObject(json) {
    let self = this;
    let fileRows = [];
    let parseResult = [];
    let outputFile;
    let fillRows;
    let horizontalRows = [
      [],
      []
    ];

    fillRows = function(result) {
      var value = result.value || result.value === 0 ? result.value.toString() : self._options.undefinedString;
      value = self._escape(value);
      let item = self._escape(result.item);

      //Type header;value
      if (self._options.verticalOutput) {
        var row = [item, value];
        fileRows.push(row.join(self._options.rowDelimiter));
      } else {
        horizontalRows[0].push(item);
        horizontalRows[1].push(value);
      }
    };
    for (var prop in json) {
      var prefix = "";
      if (this._options.mainPathItem)
        prefix = this._options.mainPathItem + this._options.headerPathString;
      parseResult = this._handler.check(json[prop], prefix + prop, prop, json);

      parseResult.forEach(fillRows);
    }
    if (!this._options.verticalOutput) {
      fileRows.push(horizontalRows[0].join(this._options.rowDelimiter));
      fileRows.push(horizontalRows[1].join(this._options.rowDelimiter));
    }
    return joinRows(fileRows, this._options.endOfLine);
  }
}

module.exports = Parser;
