# Google Sheets / Apps Script setup

Do not commit the deployed Google Apps Script URL or shared secret to the repository.
Netlify's secret scanner can block a deploy when a Google Apps Script deployment URL is present in tracked files.

## Netlify environment variables

Set these in Netlify Site configuration -> Environment variables:

GOOGLE_SCRIPT_URL=<your deployed Google Apps Script /exec URL>

These values must not be placed in `.env.example`, README files, or frontend source.

## Google Apps Script

In Project Settings -> Script Properties, set:


The Apps Script deployment URL itself stays in Netlify environment variables only.
