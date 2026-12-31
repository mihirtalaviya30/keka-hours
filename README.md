# Hours Left for Keka (Unofficial)

A Chrome extension that shows your Keka hours left today and this month, when you can leave, and how long to work each day to reach your average.

![Rings design](docs/images/rings-blue.png)

## Install (Windows)

1. [Download the installer zip](docs/hours-left-installer.zip?raw=true), right-click it and choose **Extract All**.
2. Open the extracted folder and double-click **Install.bat**. It copies the files to a permanent folder, opens Chrome and copies what you need to paste.
3. In Chrome, go to `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked**, paste the copied folder into the **Folder** box and click **Select Folder**.
5. Click the extension's icon, choose **Agree and connect**, then sign in to Keka as usual.

Chrome does not let any program add an extension by itself, so steps 3 and 4 are always needed. Windows may warn you about Install.bat because it is a script from the internet; you can [read it here](installer/Install.bat) first.

**On a Mac, or without the script:** [download only the extension files](docs/hours-left-for-keka.zip?raw=true), extract them to a permanent folder and start from step 3. It needs Chrome 111 or later on a computer.

## Update

Download the new installer zip, extract it and double-click **Install.bat** again. Chrome loads the new version within a minute or so, and your settings stay.

## What it does

- Counts today's hours live until you clock out
- "If I leave at": pick a time and see today's hours and what it means for the month
- Shows the extra hours you need this month for the average you set, and how much to work each day
- Month calendar with leave, holidays and missing punches, which you can correct
- Reminders before you finish and when your day is complete
- Four designs, twelve colours or your own, light or dark
- Total lunch and tea break time for the month, with each break listed
- Month download as CSV

## Privacy

It reads only your own attendance, using the Keka session you are already signed in to. Your data stays in your browser and is not sent to the developer. See the [privacy policy](docs/privacy.html).

## Please note

This is an independent project. It is not affiliated with or endorsed by Keka. It uses the data behind Keka's own attendance page, so a change by Keka can stop it working. Treat Keka as the final record of your hours.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems [privately](SECURITY.md).

## Licence

[MIT](LICENSE). The IBM Plex Sans font files have [their own licence](extension/fonts/OFL.txt).
