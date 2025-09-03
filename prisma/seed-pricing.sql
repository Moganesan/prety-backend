INSERT INTO "Pricing" (
    id,
    name,
    amount,
    period,
    type,
    description,
    currency,
    notes
) VALUES
('pricing_standard_monthly', 'Standard', 2000, 'MONTHLY', 'SUBSCRIPTION', 'Pretty AI Standard', 'USD', NULL),
('pricing_standard_yearly',  'Standard', 1600, 'YEARLY',  'SUBSCRIPTION', 'Pretty AI Standard', 'USD', NULL),
('pricing_pro_yearly',       'Pro',      16700, 'YEARLY',  'SUBSCRIPTION', 'Pretty AI Pro',      'USD', NULL),
('pricing_pro_monthly',      'Pro',      20000, 'MONTHLY', 'SUBSCRIPTION', 'Pretty AI Standard', 'USD', NULL)
ON CONFLICT ("name", "period") DO UPDATE SET
  amount = EXCLUDED.amount,
  type = EXCLUDED.type,
  description = EXCLUDED.description,
  currency = EXCLUDED.currency,
  notes = EXCLUDED.notes;
