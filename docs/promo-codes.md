# Promo codes for friends

A friend who promotes Altiro gets their own code, like `MARCUS`. Their followers enter it when they sign up
and get **an extra free month of Pro** on top of the free week (37 days free in all). The code stays on that
account for good, so you can see who each friend sent and pay them a **flat amount for each follower who
subscribes**.

- Works the same on iPhone, Android and the website. The free month is the app's own free trial made longer,
  so there's nothing to set up in App Store Connect or Play Console.
- A code can only go on a **new account, in its first 7 days**, and only once. Nobody can switch their code to
  another friend later.
- A friend is paid for a follower who **paid at least 30 days ago and wasn't refunded**. Test purchases don't
  count.

## One-time setup

1. **Run the SQL.** Supabase → SQL Editor → New query → paste all of `supabase/promo-codes.sql` → Run.
   It's safe to run again.
2. **Update the subscriptions function.** Supabase → Edge Functions → `revenuecat-webhook` → paste the new
   `supabase/functions/revenuecat-webhook/index.ts` → Deploy. (It now notes when each account first paid and
   any refund. Do step 1 first.)

## Add a friend's code

SQL Editor, change the name, contact and amount:

```sql
insert into promo_codes (code, owner_name, owner_contact, payout_usd)
values ('MARCUS', 'Marcus Lee', 'Venmo @marcus-lee', 10);
```

- **Code:** capital letters and digits (dashes and underscores allowed), 2 to 24 characters. Followers can
  type it in any case.
- **payout_usd:** what you pay per follower who subscribes. Each friend can have their own amount.
- **free_days** (optional, default 30): the extra free days the code gives.

Then send your friend:
- **The code:** `MARCUS`
- **Their link:** `https://getaltiro.app/?promo=MARCUS`. The code fills itself in on the sign-up screen.
  Good for a bio or a story link.
- **Where to type it:** on the sign-up screen, tap **Have a promo code?**. Someone who already made an
  account can add it in **Settings → Altiro Pro** during their free week.

Note: the link fills the code in on the website. Someone who installs the app from the App Store or Google
Play types the code on the sign-up screen instead (the stores don't pass the link through).

## See how each friend is doing

```sql
select * from private.promo_report;
```

One line per code:

| Column | Meaning |
|---|---|
| signups | new accounts that used the code |
| subscribed | of those, how many have paid (refunds left out) |
| subscribed_now | how many are subscribed right now |
| payable | paid at least 30 days ago and not refunded: what you pay for |
| earned_usd | payable × the friend's amount |
| paid_usd | what you've recorded paying them |
| **owed_usd** | **what you owe them now** |

Each follower, for a closer look (email, when they joined, when they paid, refunded or not):

```sql
select * from private.promo_followers where code = 'MARCUS';
```

These are only visible to you in the SQL Editor. The app can't read them.

## Pay a friend

Once a month (for example), check `owed_usd`, pay them, then record it so it drops to zero:

```sql
insert into promo_payouts (code, amount_usd, subscribers, note)
values ('MARCUS', 30, 3, 'December, Venmo');
```

## Change or stop a code

```sql
update promo_codes set payout_usd = 15 where code = 'MARCUS';  -- a new amount (applies to the whole total)
update promo_codes set active = false where code = 'MARCUS';   -- stops new sign-ups using it
```

Followers who already used a stopped code keep their free month, and still count in the report.

## Good to know

- **Ask friends to mark it as sponsored** in their posts ("#ad", "use my code"). That's required in the US.
- **A one-page agreement per friend:** the amount per subscriber, the 30-day wait, when and how you pay.
- **Taxes:** paying one person $600 or more in a year usually means a 1099 for them. Check with whoever does
  your taxes.
- **The free month is only for new accounts.** An account made before Pro launched already has Pro for
  life, so a code doesn't change anything for it.
