/* jshint node:true */
'use strict';

// Escape the textDelimiters contained in the field
/*(https://tools.ietf.org/html/rfc4180)
   7.  If double-quotes are used to enclose fields, then a double-quote
   appearing inside a field must be escaped by preceding it with
   another double quote.
   For example: "aaa","b""bb","ccc"
*/

module.exports = function escapedDelimiters(textDelimiter, rowDelimiter, forceTextDelimiter, forceTextStrings) {  
  let endOfLine = '\n';

  if (typeof textDelimiter !== 'string') {
    throw new TypeError('Invalid param "textDelimiter", must be a string.');
  }

  if (typeof rowDelimiter !== 'string') {
    throw new TypeError('Invalid param "rowDelimiter", must be a string.');
  }

  let textDelimiterRegex = new RegExp("\\" + textDelimiter, 'g');
  let escapedDelimiter = textDelimiter + textDelimiter;

  // Whether a string is always quoted is fixed at construction, so it is decided once here rather
  // than per value.
  const forceString = forceTextDelimiter || forceTextStrings;

  return function(value) {
    // Strings are almost everything that arrives, and mixing them with numbers and booleans in one
    // path leaves it megamorphic: the `typeof` test and the `value.replace` property probe never
    // settle on a shape. Splitting the string case out is worth several percent of a large export.
    if (typeof value === 'string') {
      let hasTextDelimiter = value.indexOf(textDelimiter) >= 0;

      // Escape the textDelimiters contained in the field
      if (hasTextDelimiter) {
        value = value.replace(textDelimiterRegex, escapedDelimiter);
      }

      // Escape the whole field if it contains a rowDelimiter or a linebreak or textDelimiter
      if (forceString || hasTextDelimiter || value.indexOf(rowDelimiter) >= 0 || value.indexOf(endOfLine) >= 0) {
        value = textDelimiter + value + textDelimiter;
      }

      return value;
    }

    // Everything else, unchanged.
    let force=forceTextDelimiter;

    if(force) value = "" + value;

    if (!value.replace) return value;

    let hasTextDelimiter = value.indexOf(textDelimiter) >= 0;

    // Escape the textDelimiters contained in the field
    if (hasTextDelimiter) {
      value = value.replace(textDelimiterRegex, escapedDelimiter);
    }

    // Escape the whole field if it contains a rowDelimiter or a linebreak or textDelimiter
    if (force || hasTextDelimiter || value.indexOf(rowDelimiter) >= 0 || value.indexOf(endOfLine) >= 0) {
      value = textDelimiter + value + textDelimiter;
    }

    return value;
  };
};
