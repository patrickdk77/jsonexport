export = Parser;
declare class Parser {
    constructor(options: any);
    _options: any;
    _handler: Handler;
    _headers: any;
    _escape: (value: any) => any;
    /**
     * Generates a CSV file with optional headers based on the passed JSON,
     * with can be an Object or Array.
     *
     * @param {Object|Array} json
     * @param {Function} done(err,csv) - Callback function
     *      if error, returning error in call back.
     *      if csv is created successfully, returning csv output to callback.
     */
    parse(json: any | any[], done: Function, stream: any): any;
    get headers(): any;
    /**
     * Join each row and append it to `into`.
     *
     * Everything that does not change between rows is read once, and padding and gap filling happen
     * in place. The previous version allocated a `fillGaps` closure and a result array on every call,
     * and this is called once per input row, so on 200,000 rows that was 400,000 allocations to
     * produce something the caller immediately copied out of.
     */
    _checkRows(rows: any, into: any): void;
    _parseArray(json: any, stream: any): string;
    _parseObject(json: any): string;
}
import Handler = require("./handler");
