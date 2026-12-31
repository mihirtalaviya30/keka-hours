# Contributing

Thanks for helping. Bug reports, ideas and pull requests are welcome.

## Before you start

- For a small fix, open a pull request.
- For a new feature, open an issue first, so we agree on it before you spend time.
- Keep the main screen simple. New details belong under **More details** or **Settings**.

## Try it on your computer

1. Fork the repository and clone your fork.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. After a change, click the reload arrow on the extension.

There is nothing to install. Node.js 20 or later runs the checks:

```
npm test
npm run check
```

## Where things are

| File | What it does |
|---|---|
| `extension/calc.js` | All the hours maths, with no browser code |
| `extension/colors.js` | Theme colours and readable shades |
| `extension/popup.*` | The popup and settings |
| `extension/background.js` | Updates, the icon number and reminders |
| `extension/content.js` | Reads your attendance on a Keka page |
| `installer/Install.bat` | The Windows installer |
| `docs/` | The download page |
| `tests/` | Tests for the maths |

## Rules that keep people safe

- The extension may only contact `keka.com`, and sends nothing to anyone else.
- No new permissions unless they were agreed in an issue first.
- No code loaded from other sites, and no `eval`.
- Don't change the zip files in `docs`. The maintainer rebuilds them.
- Never post real attendance, names, company details or sign-in tokens.

`npm run check` tests the first three.

## Sending a pull request

1. Make a branch in your fork.
2. Make one change per pull request, with a test if you changed how hours are counted.
3. Fill in the short form that appears.

The maintainer reviews every pull request before it is merged. Please be kind and patient with each other. By contributing, you agree that your work is shared under the [MIT licence](LICENSE).

## For the maintainer: releasing

1. Raise `version` in `extension/manifest.json`.
2. Run `npm run build` to rebuild the downloads.
3. Commit and push. The download page updates by itself.
