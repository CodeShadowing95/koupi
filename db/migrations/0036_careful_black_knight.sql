CREATE TABLE "code_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"ip_hash" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"handled_at" timestamp with time zone,
	CONSTRAINT "code_reports_reason_valid" CHECK ("code_reports"."reason" in ('refused_at_checkout','expired','broken_link','wrong_creator','wrong_conditions','other')),
	CONSTRAINT "code_reports_status_valid" CHECK ("code_reports"."status" in ('new','accepted','dismissed')),
	CONSTRAINT "code_reports_note_len" CHECK ("code_reports"."note" is null or char_length(trim("code_reports"."note")) between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "daily_counters" DROP CONSTRAINT "daily_counters_metric_valid";--> statement-breakpoint
ALTER TABLE "codes" ADD COLUMN "new_customers_only" boolean;--> statement-breakpoint
ALTER TABLE "codes" ADD COLUMN "min_purchase" text;--> statement-breakpoint
ALTER TABLE "codes" ADD COLUMN "countries" jsonb;--> statement-breakpoint
ALTER TABLE "codes" ADD COLUMN "discount_kind" text;--> statement-breakpoint
ALTER TABLE "code_reports" ADD CONSTRAINT "code_reports_code_id_codes_id_fk" FOREIGN KEY ("code_id") REFERENCES "public"."codes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "code_reports_code_idx" ON "code_reports" USING btree ("code_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "code_reports_status_idx" ON "code_reports" USING btree ("status","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "codes" ADD CONSTRAINT "codes_min_purchase_len" CHECK ("codes"."min_purchase" is null or char_length(trim("codes"."min_purchase")) between 1 and 40);--> statement-breakpoint
ALTER TABLE "codes" ADD CONSTRAINT "codes_countries_array" CHECK ("codes"."countries" is null or jsonb_typeof("codes"."countries") = 'array');--> statement-breakpoint
ALTER TABLE "codes" ADD CONSTRAINT "codes_discount_kind_valid" CHECK ("codes"."discount_kind" is null or "codes"."discount_kind" in ('percent','amount','free_trial','free_shipping','other'));--> statement-breakpoint
ALTER TABLE "daily_counters" ADD CONSTRAINT "daily_counters_metric_valid" CHECK ("daily_counters"."metric" in ('copy','open','search_empty','vote_up','vote_down'));