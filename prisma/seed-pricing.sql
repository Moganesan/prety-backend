INSERT INTO "Pricing" (id, name, amount, period, description, currency, type, "createdAt", "updatedAt", notes) VALUES
-- USD Pricing
('cmf28cdcn0000ud74q911q9gg', 'Standard', 20, 'MONTHLY', 'Pretty AI Standard', 'USD', 'SUBSCRIPTION', '2025-09-02T07:31:31.665Z', '2025-09-02T07:43:04.091Z', NULL),
('cmf28cdct0002ud74ks15kqy1', 'Standard', 160, 'YEARLY', 'Pretty AI Standard', 'USD', 'SUBSCRIPTION', '2025-09-02T07:31:31.665Z', '2025-09-02T07:43:14.297Z', NULL),
('cmf28cdct0003ud742arm513p', 'Pro', 167, 'YEARLY', 'Pretty AI Pro', 'USD', 'SUBSCRIPTION', '2025-09-02T07:31:31.665Z', '2025-09-02T07:43:14.297Z', NULL),
('cmf2814pf0004ud74p1zou5z4', 'Pro', 200, 'MONTHLY', 'Pretty AI Pro', 'USD', 'SUBSCRIPTION', '2025-09-02T07:38:20.307Z', '2025-09-02T07:43:16.789Z', NULL),
-- INR Pricing (actual rupee values - convert to paise in API)
('cmf28cdcn0000ud74q911q9gg-inr', 'Standard', 1762, 'MONTHLY', 'Pretty AI Standard', 'INR', 'SUBSCRIPTION', '2025-09-02T07:31:31.665Z', '2025-09-02T07:43:04.091Z', NULL),
('cmf28cdct0002ud74ks15kqy1-inr', 'Standard', 1409, 'YEARLY', 'Pretty AI Standard', 'INR', 'SUBSCRIPTION', '2025-09-02T07:31:31.665Z', '2025-09-02T07:43:14.297Z', NULL),
('cmf28cdct0003ud742arm513p-inr', 'Pro', 14714, 'YEARLY', 'Pretty AI Pro', 'INR', 'SUBSCRIPTION', '2025-09-02T07:31:31.665Z', '2025-09-02T07:43:14.297Z', NULL),
('cmf2814pf0004ud74p1zou5z4-inr', 'Pro', 17622, 'MONTHLY', 'Pretty AI Pro', 'INR', 'SUBSCRIPTION', '2025-09-02T07:38:20.307Z', '2025-09-02T07:43:16.789Z', NULL);
