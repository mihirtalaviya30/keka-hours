# Hours Left for Keka (Unofficial)

A Chrome extension that shows your Keka hours left today and this month, when you can leave, and how long to work each day to reach your average.

![Rings design](docs/images/rings-blue.png)

## Install

1. [Download the zip](docs/hours-left-for-keka.zip?raw=true), right-click it and choose **Extract All**. Keep the folder somewhere permanent, like Documents.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the extracted folder, the one with `manifest.json` inside.
4. Click the puzzle icon in the toolbar and pin **Hours Left for Keka**.
5. Click its icon, choose **Agree and connect**, then sign in to Keka as usual.

It needs Chrome 111 or later on a computer.

## Update

Download the new zip, extract it and replace the files in the same folder. Then open `chrome://extensions` and click the reload arrow on the extension. Your settings stay.

## What it does

- Counts today's hours live until you clock out
- "If I leave at": pick a time and see today's hours and what it means for the month
- Shows the extra hours you need this month for the average you set, and how much to work each day
- Month calendar with leave, holidays and missing punches, which you can correct
- Reminders before you finish, and if you forget to clock out
- Four designs, twelve colours or your own, light or dark
- Month download as CSV

## Privacy

It reads only your own attendance, using the Keka session you are already signed in to. Your data stays in your browser and is not sent to the developer. See the [privacy policy](docs/privacy.html).

## Please note

This is an independent project. It is not affiliated with or endorsed by Keka. It uses the data behind Keka's own attendance page, so a change by Keka can stop it working. Treat Keka as the final record of your hours.
