-- 0012_drop_old_signup: step 19 drops the two step 14 calls that 0011 kept as thin wrappers over their _v2, now that
-- nothing calls them: register_signup and submit_message. Every sign-up and every message has gone through
-- register_signup_v2 and submit_message_v2 since step 15 (/api/register, /api/message, and from step 19 the test seed,
-- scripts/test-seed.mjs).
--
-- One transaction. Each is named by its exact argument list, as 0011 left it, so no other function can be dropped by
-- mistake. Nothing else changes: no table, column, row, grant or other function. The _v2 functions stay as they are.
--
-- Not additive, so it is applied to production only when Aqua asks, after the step 19 code is deployed (the code
-- before step 15 is the last that called these). Before December 21, 2026 only if he says so.

begin;

drop function public.register_signup(uuid, text, jsonb, text, text, boolean, text, boolean, boolean, text, text, integer, text);
drop function public.submit_message(uuid, text, text, text, text, text, text, jsonb);

commit;
