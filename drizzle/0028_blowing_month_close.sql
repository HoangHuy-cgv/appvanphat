CREATE TABLE `blowing_month_close` (
	`month` text PRIMARY KEY NOT NULL,
	`revenue` integer NOT NULL,
	`cost` integer NOT NULL,
	`result` integer NOT NULL,
	`vp_share` integer NOT NULL,
	`tn_share` integer NOT NULL,
	`closed_by` text NOT NULL,
	`closed_at` integer NOT NULL,
	CONSTRAINT "blowing_month_close_revenue_non_negative" CHECK("blowing_month_close"."revenue" >= 0),
	CONSTRAINT "blowing_month_close_cost_non_negative" CHECK("blowing_month_close"."cost" >= 0),
	CONSTRAINT "blowing_month_close_result_matches" CHECK("blowing_month_close"."result" = "blowing_month_close"."revenue" - "blowing_month_close"."cost"),
	CONSTRAINT "blowing_month_close_shares_match" CHECK("blowing_month_close"."vp_share" + "blowing_month_close"."tn_share" = "blowing_month_close"."result")
);
