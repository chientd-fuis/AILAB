CREATE TABLE "code_chat_messages" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"chat_id" uuid NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"reads" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"edit_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"done" boolean DEFAULT true NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"cost_usd" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "code_chats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"repo_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text DEFAULT 'Cuộc chat mới' NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "code_chat_messages" ADD CONSTRAINT "code_chat_messages_chat_id_code_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."code_chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_chats" ADD CONSTRAINT "code_chats_repo_id_repos_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_chats" ADD CONSTRAINT "code_chats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "code_chat_messages_chat_idx" ON "code_chat_messages" USING btree ("chat_id");--> statement-breakpoint
CREATE INDEX "code_chats_repo_idx" ON "code_chats" USING btree ("repo_id");