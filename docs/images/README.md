# Documentation images

PNG assets for the root **README**. Captures come from the current app in
practice mode: the landing page signed out, then the sample household with the
guided tour closed. Desktop captures are 1440×900 at device scale factor 1;
phone is 390×844 at device scale factor 2. Re-capture after UI changes.

| File | Capture |
|------|---------|
| `landing.png` | Landing hero: "Know what's safe to spend.", sample pass, mascot and tape (1440×900) |
| `landing-pipeline.png` | Landing → **Follow one purchase**: Netflix selected at **Resolve** (1440×900) |
| `landing-lab.png` | Landing → **What if?** lab with chart and Ask the ledger chips (1440×900) |
| `overview.png` | Sample household → **Overview** (1440×900) |
| `transactions.png` | **Transactions** from the top (1440×900) |
| `add-spend.png` | **New transaction** sheet: $17.99, Apple selected, not saved (1440×900) |
| `insights.png` | **Insights** from the top: runway, weekly pace, month to date (1440×900) |
| `insights-phone.png` | **Insights** on a phone (390×844 at 2×, saved as 780×1688) |
| `subscriptions.png` | **Subscriptions**: run-rate, active streams, possible charges (1440×900) |
| `forecast.png` | **Forecast** with the 30-day view, cash line and summary (1440×900) |
| `alerts.png` | **Alerts** with two open server-rule alerts (1440×900) |
| `ask.png` | **Ask** after "Can I afford a $60 night out this week?" (1440×900) |
| `imports.png` | **Imports** with a statement CSV mapped (full page, 1440×1454) |
| `rules.png` | **Rules** after saving and applying a COFFEE → Dining rule (1440×900) |
| `reports.png` | **Reports** monthly close (full page, 1440×1303) |
| `settings.png` | **Settings → Appearance** scrolled so the panel is fully visible (1440×900) |

**How to refresh**

1. Run the app in practice mode on a free port (for example `cd assistant && npm run dev -- --port 5399`)
   with `LEDGER_URL` pointed at a dead port and LLM keys unset, so all data is
   in memory and Ask answers are deterministic.
2. Open the landing page signed out, then choose **Explore the sample household**
   and close the **Guided tour** rail (`Close tour`) so it does not cover figures.
3. Capture the desktop views at 1440×900 with device scale factor 1 and the phone
   at 390×844 with device scale factor 2:
   - **Follow one purchase**: pick **Netflix** and the **Resolve** stage.
   - **Add a spend**: click **New transaction**, enter `17.99` and search `apple`,
     pick Apple, and capture without saving.
   - **Imports**: upload a small CSV (`Date,Description,Amount,Category` with a
     few rows), wait for the column mapping, and capture without starting the import.
   - **Rules**: fill "When merchant contains" with `COFFEE`, set category Dining,
     preview, choose **Save and apply**, then wait 5 seconds for the toast to clear.
   - **Ask**: click "Can I afford a $60 night out this week?" and wait for the reply.
   - **Settings**: open `/app/settings/appearance` and scroll to the Appearance panel.
4. Save under `docs/images/` and update the README if a section moved.

The `/ops` terminal signs in against a live wallet, so the signed-out console is
empty and is not captured. Use **F2** there with a live ledger when a terminal
figure is needed.

## Archive

`assistant-signin.png`, `assistant-overview.png`, `assistant-send.png`,
`assistant-ask.png` — older multi-pane UI; kept for history only.
