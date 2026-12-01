# DTRS11 Story Ratings

A small website where designers rate the 21 stories found in the DTRS11 meeting transcripts and see the combined results. Anyone with the link can rate, without an account. Ratings are anonymous and stored in a Google Sheet you own.

- **Results** (the start page): a scatter of stories by average strangeness and transferability, and a table of all 21 stories with averages and the spread of ratings for openness, strangeness and transferability.
- **Rate story**: the story card (the story, its beginning, middle and end, why it is a story), the transcript passage with the three parts highlighted, the three questions on a 1–5 scale with optional comments, and how others have rated it.
- **Story Finder** (second tab): the 21 story cards beside the full transcripts of meetings 02–20, with each story boxed in place and its beginning, middle and end highlighted. Select a card, or a turn number on it, to jump to that point in the transcript.

## Files

| File | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | The site |
| `data.js` | The 21 stories and their transcript passages |
| `finder.js`, `finder-data.json` | The Story Finder tab and the full transcripts it shows (loaded only when the tab opens) |
| `config.js` | Where ratings are sent: the only file you edit |
| `apps-script/Code.gs` | The storage script that runs inside your Google Sheet |

## Try it first (demo mode)

While `config.js` has no endpoint, the site runs in demo mode: everything works, but ratings stay in the browser that made them. To open it locally:

```bash
cd story-rating-site && python3 -m http.server 8766
```

Then visit http://localhost:8766.

## 1. Connect the Google Sheet (about 5 minutes)

1. Create a new Google Sheet, for example "DTRS11 story ratings".
2. In the sheet, open **Extensions → Apps Script**.
3. Delete what is in `Code.gs` there and paste in the whole of `apps-script/Code.gs`. Save.
4. Select **Deploy → New deployment**. Choose the type **Web app**, and set:
   - **Execute as:** Me
   - **Who has access:** Anyone
5. Select **Deploy**, then **Authorize access** and allow it for your Google account. Google warns that the app is unverified, because you wrote it yourself. Choose **Advanced → Go to (project name)** to continue.
6. Copy the **Web app URL** (it ends in `/exec`).
7. Paste it into `config.js`:

   ```js
   window.STORY_RATING_CONFIG = { endpoint: 'https://script.google.com/macros/s/…/exec' };
   ```

The first rating creates a tab called **Ratings** in the sheet, with one row per rating. If you later change `Code.gs`, use **Deploy → Manage deployments → Edit → New version**, so the URL stays the same.

## 2. Put the site online

The site is plain files with no build step. Any static host works. Two easy options:

- **Netlify Drop:** go to app.netlify.com/drop and drag the `story-rating-site` folder onto the page. You get a public link straight away.
- **GitHub Pages:** push the folder to a repository and turn on Pages in the repository settings.

Share the link with your designers.

## How ratings are stored

- Each browser gets a random id the first time someone rates. It is kept in that browser only, so a person can change their own rating later. Submitting again for the same story replaces their earlier row instead of adding a new one.
- The sheet stores the time, the story, the browser id, the three scores and the three optional comments. It stores no name, email or IP address.
- The results page receives every rating and comment, but never the browser ids.
- The script refuses unknown stories, scores outside 1–5, and comments over 600 characters. It also neutralises comments that look like spreadsheet formulas, and silently ignores submissions from bots that fill in a hidden field.

## Limits to know

- **One rating per browser, not per person.** Because nobody signs in, someone can rate again from another browser or a private window. For a research sample, note this, and look in the sheet for bursts of near-identical rows before analysing.
- **Anyone with the link can submit.** Keep the link within your community. You can delete unwanted rows in the sheet at any time; they disappear from the results on the next page load.
- **Comments are public to everyone who opens the site.** The form says that ratings are shared; tell raters that comments are shared too.
- **Quotas:** Google Apps Script handles tens of thousands of requests a day on a free account, which is far more than a rating study needs.

## The questions

| Dimension | Question | 1 | 5 |
|---|---|---|---|
| Openness | How complete does this story feel to you? Is there a moment you think is missing, or a part you would fill in yourself? | Complete, nothing missing | Very open, lots to fill in |
| Strangeness | How surprising is this story compared with your own experience? Does anything in it feel unfamiliar or unexpected to you? | Very familiar | Very surprising |
| Transferability | How easily could this story lead you to a new idea? Can you picture taking something from it into a design of your own? | Hard to build on | Full of new ideas |

To change the wording, edit the `<legend>` text and the end labels in `index.html`.
