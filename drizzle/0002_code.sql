CREATE TABLE "code_commits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"repo_id" uuid NOT NULL,
	"edit_id" uuid,
	"kind" text NOT NULL,
	"path" text NOT NULL,
	"branch" text NOT NULL,
	"sha" text NOT NULL,
	"parent_sha" text,
	"blob_sha_after" text,
	"created" boolean DEFAULT false NOT NULL,
	"message" text NOT NULL,
	"instruction" text,
	"undo_of" uuid,
	"undone_by" uuid,
	"html_url" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "code_edits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"repo_id" uuid NOT NULL,
	"path" text NOT NULL,
	"branch" text NOT NULL,
	"base_sha" text,
	"original" text,
	"proposed" text NOT NULL,
	"instruction" text NOT NULL,
	"summary" text,
	"model" text NOT NULL,
	"cost_usd" double precision DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "repos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"default_branch" text NOT NULL,
	"language" text,
	"private" boolean DEFAULT true NOT NULL,
	"protected" boolean DEFAULT false NOT NULL,
	"html_url" text NOT NULL,
	"pushed_at" timestamp with time zone,
	"vercel_project_id" text,
	"vercel_project_name" text,
	"added_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repos_full_name_unique" UNIQUE("full_name")
);
--> statement-breakpoint
ALTER TABLE "code_commits" ADD CONSTRAINT "code_commits_repo_id_repos_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_commits" ADD CONSTRAINT "code_commits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_edits" ADD CONSTRAINT "code_edits_repo_id_repos_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_edits" ADD CONSTRAINT "code_edits_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repos" ADD CONSTRAINT "repos_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "code_commits_repo_idx" ON "code_commits" USING btree ("repo_id");--> statement-breakpoint
CREATE INDEX "code_edits_repo_idx" ON "code_edits" USING btree ("repo_id");