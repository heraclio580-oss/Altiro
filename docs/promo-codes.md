# Promo codes for friends

A friend who promotes Altiro gets their own code, like `MARCUS`. Their followers enter it when they sign up
and get **an extra free week of Pro** on top of the free week (14 days free in all; the app says "7 extra free days"). The code stays on that
account for good, so you can see who each friend sent and pay them a **flat amount for each follower who
subscribes**. A friend whose followers stick around can later be **switched to a share of what their followers
pay** (see "Switch a friend to a revenue share").

- Works the same on iPhone, Android and the website. The extra week is the app's own free trial made longer,
  so there's nothing to set up in App Store Connect or Play Console.
- A code can only go on a **new account, in its first 7 days**, and only once. Nobody can switch their code to
  another friend later.
- A friend is paid for a follower who **paid at least 30 days ago and wasn't refunded**. Test purchases don't
  count.

## One-time setup

1. **Run the SQL.** Supabase → SQL Editor → New query → paste all of `supabase/promo-codes.sql` → Run.
   It's safe to run again.
2. **Update the subscriptions function.** Supabase → Edge Functions → `revenuecat-webhook` → paste the new
   `supabase/functions/revenuecat-webhook/index.ts` → Deploy. (It now notes when each account first paid, and
   saves every payment and refund for revenue shares. Do step 1 first.)

## Add a friend's code

SQL Editor, change the name, contact and amount:

```sql
insert into promo_codes (code, owner_name, owner_contact, payout_usd)
values ('MARCUS', 'Marcus Lee', 'Venmo @marcus-lee', 10);
```

- **Code:** capital letters and digits (dashes and underscores allowed), 2 to 24 characters. Followers can
  type it in any case.
- **payout_usd:** what you pay per follower who subscribes. Each friend can have their own amount.
- **free_days** (optional, default 7): the extra free days the code gives.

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
| payout_type | `flat` or `share` |
| flat_payable | followers on the flat amount who paid at least 30 days ago and weren't refunded |
| share_revenue_usd | for a revenue share: what reached you from their followers on the share |
| earned_usd | flat_payable × the flat amount, plus the share of share_revenue_usd |
| paid_usd | what you've recorded paying them |
| **owed_usd** | **what you owe them now** |

Each follower, for a closer look (email, when they joined and first paid, refunded or not, which deal they
count under, and what they've paid in all):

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

## Switch a friend to a revenue share

For a friend whose followers stay subscribed, a share can be worth more to them than the flat amount:

```sql
update promo_codes
set payout_type = 'share', share_pct = 25, share_from = current_date, share_months = 12
where code = 'MARCUS';
```

- **share_pct:** their percentage, here 25%.
- **share_from:** the switch date. Followers who **first pay on or after it** count toward the share. Followers
  who first paid before it **stay on the flat amount**, so nobody is paid twice for the same person, and
  everything they already earned stays.
- **share_months** (optional): only each follower's first so many months count, here 12. Leave it out
  (`null`) for no limit.
- **What the share is of:** what actually reaches you, after Apple's or Google's cut and tax. Where the store
  didn't report it, 85% of the price is used (the small-business store fee).
- **Same wait as the flat amount:** a payment counts once it's 30 days old. A refund comes off right away.

To switch back: `update promo_codes set payout_type = 'flat' where code = 'MARCUS';`

Payments are recorded from the day the updated subscriptions function is live (setup step 2), so a share only
covers payments from then on.

## Change or stop a code

```sql
update promo_codes set payout_usd = 15 where code = 'MARCUS';  -- a new amount (applies to the whole total)
update promo_codes set active = false where code = 'MARCUS';   -- stops new sign-ups using it
```

Followers who already used a stopped code keep their extra week, and still count in the report.

If a follower is refunded after you've already paid for them, `owed_usd` goes below zero. That's a credit
against the friend's next payout.

## Good to know

- **Ask friends to mark it as sponsored** in their posts ("#ad", "use my code"). That's required in the US.
- **A one-page agreement per friend:** the amount per subscriber, the 30-day wait, when and how you pay.
- **Taxes:** paying one person $600 or more in a year usually means a 1099 for them. Check with whoever does
  your taxes.
- **The extra week is only for new accounts.** An account made before Pro launched already has Pro for
  life, so a code doesn't change anything for it.
