CREATE TABLE "approval_stages" (
	"stage_id" integer PRIMARY KEY NOT NULL,
	"stage_name" text NOT NULL,
	"stage_order" integer NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "approval_stages_stage_order_unique" UNIQUE("stage_order"),
	CONSTRAINT "approval_stages_role_unique" UNIQUE("role")
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"approval_id" text PRIMARY KEY NOT NULL,
	"proposal_id" text NOT NULL,
	"version_id" text NOT NULL,
	"stage_id" integer NOT NULL,
	"approver_id" text NOT NULL,
	"action" text NOT NULL,
	"comment" text NOT NULL,
	"allocated_amount" integer,
	"action_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fund_releases" (
	"release_id" text PRIMARY KEY NOT NULL,
	"proposal_id" text NOT NULL,
	"released_amount" integer NOT NULL,
	"released_by" text NOT NULL,
	"released_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fund_releases_proposal_id_unique" UNIQUE("proposal_id")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"notification_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"proposal_id" text NOT NULL,
	"message" text NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proposal_budget_items" (
	"item_id" text PRIMARY KEY NOT NULL,
	"version_id" text NOT NULL,
	"item_name" text NOT NULL,
	"qty" integer NOT NULL,
	"unit_cost" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proposal_versions" (
	"version_id" text PRIMARY KEY NOT NULL,
	"proposal_id" text NOT NULL,
	"version_no" integer NOT NULL,
	"file_name" text NOT NULL,
	"amount" integer NOT NULL,
	"description" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proposals" (
	"proposal_id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"department" text NOT NULL,
	"requested_amount" integer NOT NULL,
	"current_stage" integer,
	"required_stages" integer[] NOT NULL,
	"status" text NOT NULL,
	"allocated_amount" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"user_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text DEFAULT '' NOT NULL,
	"role" text NOT NULL,
	"department" text NOT NULL,
	"id_number" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_proposal_id_proposals_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("proposal_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_version_id_proposal_versions_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."proposal_versions"("version_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_stage_id_approval_stages_stage_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."approval_stages"("stage_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_approver_id_users_user_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fund_releases" ADD CONSTRAINT "fund_releases_proposal_id_proposals_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("proposal_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fund_releases" ADD CONSTRAINT "fund_releases_released_by_users_user_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."users"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_proposal_id_proposals_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("proposal_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_budget_items" ADD CONSTRAINT "proposal_budget_items_version_id_proposal_versions_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."proposal_versions"("version_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposal_versions" ADD CONSTRAINT "proposal_versions_proposal_id_proposals_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."proposals"("proposal_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_student_id_users_user_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_current_stage_approval_stages_stage_id_fk" FOREIGN KEY ("current_stage") REFERENCES "public"."approval_stages"("stage_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_approvals_proposal_action_at" ON "approvals" USING btree ("proposal_id","action_at");--> statement-breakpoint
CREATE INDEX "idx_approvals_approver_id" ON "approvals" USING btree ("approver_id");--> statement-breakpoint
CREATE INDEX "idx_fund_releases_released_by" ON "fund_releases" USING btree ("released_by");--> statement-breakpoint
CREATE INDEX "idx_notifications_user_read_created" ON "notifications" USING btree ("user_id","is_read","created_at");--> statement-breakpoint
CREATE INDEX "idx_budget_items_version_id" ON "proposal_budget_items" USING btree ("version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_proposal_versions_proposal_ver" ON "proposal_versions" USING btree ("proposal_id","version_no");--> statement-breakpoint
CREATE INDEX "idx_proposals_student_id" ON "proposals" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "idx_proposals_status_stage" ON "proposals" USING btree ("status","current_stage");--> statement-breakpoint
CREATE INDEX "idx_proposals_updated_at" ON "proposals" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "idx_users_role" ON "users" USING btree ("role");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_id_number" ON "users" USING btree ("id_number");