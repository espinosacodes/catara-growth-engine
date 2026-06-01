# Demo Script — 3-minute walkthrough

A reference for narrating a short demo of this project. Read each section
out loud once before recording. Sentences are short on purpose. Pause
between them. The visuals carry the rest.

---

## Before you record (paste in terminal)

```bash
cd /path/to/catara-growth-engine

SUPABASE_URL="$(grep '^SUPABASE_URL=' .env | cut -d= -f2-)"
SERVICE_KEY=$(grep '^SUPABASE_SERVICE_ROLE_KEY=' .env | cut -d= -f2-)
ORG="00000000-0000-0000-0000-000000000001"

curl -s -X DELETE "$SUPABASE_URL/rest/v1/communications_log?org_id=eq.$ORG" -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" -H "Prefer: return=minimal" -o /dev/null
curl -s -X DELETE "$SUPABASE_URL/rest/v1/meetings?org_id=eq.$ORG" -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" -H "Prefer: return=minimal" -o /dev/null
curl -s -X PATCH "$SUPABASE_URL/rest/v1/leads?org_id=eq.$ORG" -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" -H "Content-Type: application/json" -H "Prefer: return=minimal" -d '{"pipeline_stage":"new","last_contacted_at":null,"decision_maker_email":"founder@catara.example"}' -o /dev/null

echo "✓ ready to record"
```

---

# The script

## 0:00 → 0:15 — Hi (on camera)

> Hi. The challenge was to launch a B2B reconciliation product in a new market, with AI doing most of the sales work.
>
> I picked Mexico. Mexican companies face exactly the kind of invoice-matching pain this product solves.
>
> I built the system that sells the product itself, in Spanish.
>
> Let me show you.

---

## 0:15 → 0:40 — The system

> This is the map.
>
> Leads come in on the left. The agent in the middle reads each lead, pulls the right tax context, writes the email, sends it, and books the meeting.
>
> One thing worth flagging. The sales side and Catara's actual product run on different databases. Different workloads. They talk through events, not by sharing storage.

---

## 0:40 → 1:30 — One real email

> Let me run it.
>
> First lead — a real Mexican company.
>
> The agent loads everything we know about them. Pulls the right tax context. And now it writes the email, live. You can see the words appear.
>
> The quality check just passed. No salesy words. No exclamation marks. No fake friendliness.
>
> It sent through a real email service.
>
> Let me switch to my inbox.
>
> There it is. In Spanish. Talking about this company's exact pain.
>
> The whole thing cost less than a cent.

---

## 1:30 → 2:10 — One real meeting

> Now imagine the prospect replies.
>
> I'll simulate that here. The reply says: yes, I'm interested, this week.
>
> The agent reads it. Classifies it as interested. Picks the next free slot. Books a meeting.
>
> Let me show you.
>
> Here it is in the calendar app, with the meeting link.
>
> And here it is in my Google Calendar too.
>
> Real invite. Real meeting URL.
>
> From a yes to a calendar event — about three seconds.

---

## 2:10 → 2:30 — Same flow, drawn

> Same logic, but visual.
>
> This is the same flow drawn out as a diagram. Both versions read the same instructions and call the same actions.
>
> The code version is what runs in production.
>
> The diagram version is what an operations person can edit without writing code.

---

## 2:30 → 2:50 — The numbers

> Now the business side.
>
> The average customer pays us about fourteen thousand dollars a year. We acquire them for about two thousand. Each customer is worth more than five times what they cost. We earn that back in three months.
>
> Growth is organic. A free public calculator that shows companies their hidden costs. An open knowledge base for the Mexican tax rules. And partnerships with the accounting tools Mexican companies already use.

---

## 2:50 → 3:00 — Thanks (on camera)

> Three pieces. One working repo. Real emails landing in inboxes. Real meetings landing in calendars.
>
> Mexico is ready.
>
> Thank you for watching.

---

# Tabs to have open

```
1. ARCHITECTURE.md       — for the 0:15 → 0:40 system map
2. Terminal              — for pnpm demo and the simulate-reply step
3. founder@catara.example     — your inbox, for showing the email arrives
4. https://app.cal.com/bookings   — to show the booking event
5. https://calendar.google.com    — to show the Google Calendar invite
6. http://localhost:5678          — n8n canvas for the diagram segment
7. STRATEGY.md           — for the numbers segment (Pillar 2 callout)
```

---

# If something fails on camera

- **`pnpm demo` errors** → switch to inbox and say: "earlier runs already landed — let me show you those instead."
- **No email visible in inbox** → check the Postmark Activity tab (account.postmarkapp.com).
- **n8n looks empty** → execute the workflow live by clicking the green button top right.
- **Cal.com slot rejected** → just move on. The earlier bookings are still in the calendar.

Keep going either way. The visuals already loaded carry the story.

---

# Submission checklist

- [ ] Video is **3 minutes or under** (never over)
- [ ] Your face visible at 0:00–0:15 and 2:50–3:00
- [ ] Voice audible, no background noise
- [ ] Mexican Spanish email shown on screen and read aloud
- [ ] Google Calendar event visible at minute 2
- [ ] Number on screen during the numbers segment (the table in STRATEGY.md)
- [ ] Repo URL ready to drop in the Google Drive folder alongside the MP4

---

# Likely follow-up questions

A few things to have ready:

- **Why Mexico, not Brazil?** The tax pain in Mexico (CFDI 4.0, Complemento de Pago, pagos consolidados) maps directly onto what a reconciliation engine solves. Brazil has its own invoice system and would need different domain context.
- **How does the AI know about Mexican tax rules?** I loaded eight real chunks of regulation into a database and the agent retrieves the relevant ones for each lead before writing.
- **Does this scale?** Yes. The two main systems (sales and reconciliation) are independent. Each can scale on its own. Cost per email is about one cent.
- **What about replies that aren't "interested"?** The agent classifies into seven different intents — interested, pricing objection, timing objection, authority objection, not interested, out of office, other. Each routes differently in the pipeline.
- **What would I build first if this went to production?** A public calculator that shows companies their hidden costs, partner integrations with the accounting tools Mexican companies already use, and a monthly savings report to existing customers.
