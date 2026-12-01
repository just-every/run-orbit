# Getting started

Orbit runs on your own computer. Open a terminal (on a Mac, Terminal in Applications → Utilities; on Windows, your WSL2 distribution), copy this line into it and press Enter:

```sh
curl -fsSL https://runeditrun.com/install.sh | sh -s -- dev just-every/run-orbit
```

Git is required; rer brings Node and pnpm. Already have Node 22 or later? `npx -y @runeditrun/rer dev just-every/run-orbit` does the same.

The line installs `rer`, the Run Edit Run command, clones Orbit's `main` into a `run-orbit` folder, installs everything, prepares a local trial owner (`owner@run-orbit.test`) and starts Orbit. Open the private `RER_OPEN` link it prints, on the same computer: you are already signed in. Your first sign-in asks for your business name, time zone, currency and pipeline stages. This free copy runs only on your computer and nobody else can open it. It sends no email until you add your own SendGrid settings in Settings › Mail › Sender; after that, customer mail you approve is real.

If a later terminal says `rer: command not found`, run `~/.local/bin/rer cli path` and then the one line it prints; it puts `rer` on your PATH and changes no shell file itself. Until you do, type `~/.local/bin/rer` in place of `rer`. To start Orbit again later, run the same line from the same folder, or `cd run-orbit && rer dev`. `rer dev --stop` stops it.

## Prepare a deal quote

1. Open an opportunity with a company and a contactable recipient who belongs to that company. On the opportunity page, open **Quotes** and add products and their default USD prices to the **Company price book**. The book is available on that company’s other opportunities.
2. Choose **Create quote**. Select a recipient and products, then set quantities, USD unit prices, discounts, and the expiry date. Choose how to treat US sales tax. Enter a rate to charge tax on the discounted subtotal, or explain why tax is exempt or uncollected.
3. Choose **Save version for review**. Check the recipient, lines, tax disclosure and total, then approve that version for PDF export. Orbit saves the PDF for you to download.
4. Use **Edit as new version** for changes. The new version needs approval, and earlier approved PDFs are available under **Previous versions**. If the saved recipient changes or the quote expires before approval, save and review a fresh version.

An approved PDF keeps the reviewed text and recipient after a record merge. Orbit stops a company merge when both price books contain a product with the same name, or both companies have quote history for the same opportunity. Both sets of records stay available.

Next: the [Overview](overview.md) explains NOW, scores and approvals, [Run it locally](../RUN-LOCALLY.md) lists every command, and [Operations](../OPERATIONS.md) covers deploying Orbit to your own Cloudflare account.
