/**
 * @OnlyCurrentDoc  Limits this script's access to the one spreadsheet it is attached to.
 */

/**
 * DTRS11 Story Ratings: storage for the rating site, in a Google Sheet you own.
 *
 * Paste this whole file into the Apps Script editor of a Google Sheet
 * (Extensions > Apps Script), then deploy it as a web app that "Anyone" can
 * access. Steps are in README.md.
 *
 *   GET  ?action=list   -> {ok, responses: [...], raters}   every rating, without rater ids
 *   POST (JSON as text) -> {ok}                              saves or replaces one rating
 *
 * One rating per story per browser: a second submission from the same anonymous
 * browser id replaces the earlier row. No names, emails or IP addresses are stored.
 */

var SHEET_NAME = 'Ratings';
var HEADERS = ['submitted_at', 'story', 'rater', 'openness', 'strangeness', 'transferability',
               'comment_openness', 'comment_strangeness', 'comment_transferability'];
var STORY_IDS = ['s02-1', 's03-1', 's03-2', 's08-1', 's08-2', 's08-3', 's09-1', 's09-2', 's11-1', 's11-2',
                 's12-1', 's14-1', 's14-2', 's14-3', 's15-1', 's18-1', 's18-2', 's19-1', 's19-2', 's19-3', 's20-1'];
var MAX_COMMENT = 600;

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'list';
  if (action !== 'list') return json_({ok: false, error: 'Unknown action.'});
  var values = sheet_().getDataRange().getValues();
  var responses = [];
  var raters = {};
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[1]) continue;
    raters[r[2]] = true;
    responses.push({
      at: r[0] instanceof Date ? r[0].toISOString() : String(r[0]),
      story: String(r[1]),
      o: Number(r[3]), s: Number(r[4]), t: Number(r[5]),
      co: String(r[6] || ''), cs: String(r[7] || ''), ct: String(r[8] || '')
    });
  }
  return json_({ok: true, responses: responses, raters: Object.keys(raters).length});
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ok: false, error: 'The rating could not be read.'});
  }
  // A filled-in hidden field means an automated form filler, not a person.
  if (body.website) return json_({ok: true});

  var story = String(body.story || '');
  var rater = String(body.rater || '');
  if (STORY_IDS.indexOf(story) < 0) return json_({ok: false, error: 'Unknown story.'});
  if (!/^[A-Za-z0-9-]{8,64}$/.test(rater)) return json_({ok: false, error: 'Missing browser id.'});
  var scores = [score_(body.o), score_(body.s), score_(body.t)];
  if (scores.indexOf(null) >= 0) return json_({ok: false, error: 'Each question needs a rating from 1 to 5.'});

  var row = [new Date(), story, rater, scores[0], scores[1], scores[2],
             comment_(body.co), comment_(body.cs), comment_(body.ct)];

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sheet = sheet_();
    var values = sheet.getDataRange().getValues();
    for (var i = values.length - 1; i >= 1; i--) {
      if (values[i][1] === story && values[i][2] === rater) {
        sheet.getRange(i + 1, 1, 1, row.length).setValues([row]);
        return json_({ok: true, updated: true});
      }
    }
    sheet.appendRow(row);
    return json_({ok: true, updated: false});
  } finally {
    lock.releaseLock();
  }
}

function score_(v) {
  var n = Number(v);
  return (n >= 1 && n <= 5 && Math.floor(n) === n) ? n : null;
}

function comment_(v) {
  var text = String(v || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, MAX_COMMENT);
  // Stop the sheet from treating a comment as a formula.
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
