CREATE TABLE "stored_files" (
	"id" text PRIMARY KEY NOT NULL,
	"data" "bytea" NOT NULL,
	"mime_type" text DEFAULT 'application/octet-stream' NOT NULL,
	"original_name" text DEFAULT '' NOT NULL,
	"size" integer DEFAULT 0 NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "counters" (
	"id" text PRIMARY KEY NOT NULL,
	"sequence" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allowed_routes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"data_scope" text DEFAULT 'all' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"description" text DEFAULT '' NOT NULL,
	"head_name" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "departments_name_unique" UNIQUE("name"),
	CONSTRAINT "departments_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"username" text,
	"email" text NOT NULL,
	"password" text NOT NULL,
	"role" text DEFAULT 'user' NOT NULL,
	"data_scope" text DEFAULT 'all' NOT NULL,
	"employee_id" text,
	"allowed_routes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"deleted_at" timestamp with time zone,
	"base_salary" double precision DEFAULT 0 NOT NULL,
	"salary_days" integer DEFAULT 30 NOT NULL,
	"office_location" text,
	"phone" text,
	"emergency_name" text,
	"emergency_phone" text,
	"current_address" text,
	"permanent_address" text,
	"dob" timestamp with time zone,
	"gender" text,
	"blood_group" text,
	"department" text,
	"designation" text,
	"pan" text,
	"joining_date" timestamp with time zone,
	"employment_type" text DEFAULT 'Full Time' NOT NULL,
	"probation_start_date" timestamp with time zone,
	"probation_duration_months" integer DEFAULT 3 NOT NULL,
	"probation_training_days" integer DEFAULT 0 NOT NULL,
	"probation_status" text DEFAULT 'None' NOT NULL,
	"probation_3_month_notified" boolean DEFAULT false NOT NULL,
	"probation_3_month_notified_at" timestamp with time zone,
	"six_month_report_notified" boolean DEFAULT false NOT NULL,
	"six_month_report_notified_at" timestamp with time zone,
	"probation_candidate_id" text,
	"official_conversion_date" timestamp with time zone,
	"company" text,
	"profile_image" text,
	"bio" text,
	"reporting_manager" text,
	"auto_granted_agreements_route" boolean DEFAULT false NOT NULL,
	"bank_information" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"family_information" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"education" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"experience" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"documents" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"shift" text DEFAULT '' NOT NULL,
	"separation_type" text DEFAULT '' NOT NULL,
	"exit_date" timestamp with time zone,
	"exit_reason" text,
	"reactivation_date" timestamp with time zone,
	"reactivation_reason" text,
	"status_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_login_at" timestamp with time zone,
	"password_changed_at" timestamp with time zone,
	"token_version" integer DEFAULT 0 NOT NULL,
	"failed_login_attempts" integer DEFAULT 0 NOT NULL,
	"lock_until" timestamp with time zone,
	"password_reset_token_hash" text,
	"password_reset_expires_at" timestamp with time zone,
	"break_passkey" text,
	"preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username"),
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_employee_id_unique" UNIQUE("employee_id")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"config" jsonb NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_type_unique" UNIQUE("type")
);
--> statement-breakpoint
CREATE TABLE "reporting_policies" (
	"id" text PRIMARY KEY NOT NULL,
	"manager" text NOT NULL,
	"agreement_limit" integer DEFAULT 3 NOT NULL,
	"allowed_template_ids" jsonb,
	"is_active" boolean DEFAULT true NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reporting_policies_manager_unique" UNIQUE("manager")
);
--> statement-breakpoint
CREATE TABLE "attendances" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"login_time" timestamp with time zone,
	"logout_time" timestamp with time zone,
	"status" text DEFAULT 'Present' NOT NULL,
	"total_hours" double precision DEFAULT 0 NOT NULL,
	"gross_hours" double precision DEFAULT 0 NOT NULL,
	"is_late_check_in" boolean DEFAULT false NOT NULL,
	"late_minutes" integer DEFAULT 0 NOT NULL,
	"is_late_penalty" boolean DEFAULT false NOT NULL,
	"penalty_deduction_hours" double precision DEFAULT 0 NOT NULL,
	"is_early_checkout" boolean DEFAULT false NOT NULL,
	"late_count_in_month" integer DEFAULT 0 NOT NULL,
	"late_reason" text,
	"late_reason_submitted_at" timestamp with time zone,
	"early_checkout_reason" text,
	"early_checkout_reason_submitted_at" timestamp with time zone,
	"extended_until" timestamp with time zone,
	"overtime_extensions" integer DEFAULT 0 NOT NULL,
	"auto_punched_out" boolean DEFAULT false NOT NULL,
	"is_manual_override" boolean DEFAULT false NOT NULL,
	"manual_override_reason" text,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leaves" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"leave_type" text NOT NULL,
	"start_date" timestamp with time zone NOT NULL,
	"end_date" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'Pending' NOT NULL,
	"admin_response" text,
	"attachment" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_schedules" (
	"id" text PRIMARY KEY NOT NULL,
	"date_text" text NOT NULL,
	"breaks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_schedules_date_text_unique" UNIQUE("date_text")
);
--> statement-breakpoint
CREATE TABLE "break_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"break_type" text NOT NULL,
	"start_time" timestamp with time zone DEFAULT now() NOT NULL,
	"end_time" timestamp with time zone,
	"allotted_duration" integer NOT NULL,
	"actual_duration" double precision DEFAULT 0 NOT NULL,
	"is_exceeded" boolean DEFAULT false NOT NULL,
	"exceeded_duration" double precision DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'Ongoing' NOT NULL,
	"source_request" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "break_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"reason" text NOT NULL,
	"requested_duration" integer NOT NULL,
	"status" text DEFAULT 'Pending' NOT NULL,
	"admin_comment" text,
	"is_used" boolean DEFAULT false NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"assignee" text NOT NULL,
	"assigned_by" text NOT NULL,
	"is_management_task" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"due_date" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"hours_worked" double precision NOT NULL,
	"completion" double precision NOT NULL,
	"accomplishments" text NOT NULL,
	"blockers" text DEFAULT '' NOT NULL,
	"next_plan" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "personal_reminders" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"remind_at" timestamp with time zone NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"dismissed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_contents" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"recipients" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "salary_structures" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"monthly_ctc" double precision DEFAULT 0 NOT NULL,
	"ctc_type" text DEFAULT 'monthly' NOT NULL,
	"base_salary" double precision DEFAULT 0 NOT NULL,
	"da" double precision DEFAULT 0 NOT NULL,
	"hra" double precision DEFAULT 0 NOT NULL,
	"conveyance" double precision DEFAULT 0 NOT NULL,
	"medical" double precision DEFAULT 0 NOT NULL,
	"special" double precision DEFAULT 0 NOT NULL,
	"pf_deduction" double precision DEFAULT 0 NOT NULL,
	"pt_deduction" double precision DEFAULT 0 NOT NULL,
	"tax_deduction" double precision DEFAULT 0 NOT NULL,
	"advance" double precision DEFAULT 0 NOT NULL,
	"salary_days" integer DEFAULT 30 NOT NULL,
	"office_location" text,
	"total_allowance" double precision DEFAULT 0 NOT NULL,
	"total_deduction" double precision DEFAULT 0 NOT NULL,
	"net_salary" double precision DEFAULT 0 NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "salary_structures_user_unique" UNIQUE("user")
);
--> statement-breakpoint
CREATE TABLE "payrolls" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"month" text NOT NULL,
	"monthly_ctc" double precision DEFAULT 0 NOT NULL,
	"ctc_type" text DEFAULT 'monthly' NOT NULL,
	"ctc_source" text,
	"base_salary" double precision DEFAULT 0 NOT NULL,
	"allowances" jsonb DEFAULT '{"da":0,"housing":0,"conveyance":0,"medical":0,"special":0}'::jsonb NOT NULL,
	"deductions" jsonb DEFAULT '{"pf":0,"pt":0,"tax":0,"advance":0}'::jsonb NOT NULL,
	"unprorated" jsonb DEFAULT '{"basic":0,"da":0,"hra":0,"conveyance":0,"medical":0,"special":0,"gross":0}'::jsonb NOT NULL,
	"gross_salary" double precision DEFAULT 0 NOT NULL,
	"salary_after_deductions" double precision DEFAULT 0 NOT NULL,
	"prorate_factor" double precision DEFAULT 1 NOT NULL,
	"attendance" jsonb DEFAULT '{"salaryDays":30,"presentDays":30,"leavesTaken":0,"allowedLeaves":0,"lopDays":0}'::jsonb NOT NULL,
	"emp_pan" text,
	"emp_name_override" text,
	"emp_designation_override" text,
	"emp_office_location" text,
	"net_pay_in_words" text,
	"emailed" boolean DEFAULT false NOT NULL,
	"emailed_at" timestamp with time zone,
	"net_salary" double precision DEFAULT 0 NOT NULL,
	"payment_status" text DEFAULT 'unpaid' NOT NULL,
	"payment_date" timestamp with time zone,
	"payment_method" text DEFAULT 'bank_transfer' NOT NULL,
	"reference_number" text,
	"generated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" text PRIMARY KEY NOT NULL,
	"stream" text NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"category" text NOT NULL,
	"transaction_type" text NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"amount" double precision NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"receipt_url" text DEFAULT '' NOT NULL,
	"receipt_name" text DEFAULT '' NOT NULL,
	"receipt_file" jsonb,
	"user" text,
	"resident" text,
	"user_name" text DEFAULT '' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_configs" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"stream" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pg_residents" (
	"id" text PRIMARY KEY NOT NULL,
	"full_name" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"monthly_rent" double precision DEFAULT 0 NOT NULL,
	"is_free_stay" boolean DEFAULT false NOT NULL,
	"security_deposit" double precision DEFAULT 0 NOT NULL,
	"no_deposit_required" boolean DEFAULT false NOT NULL,
	"emergency_contact" text DEFAULT '' NOT NULL,
	"aadhaar_url" text DEFAULT '' NOT NULL,
	"aadhaar_name" text DEFAULT '' NOT NULL,
	"aadhaar_file" jsonb,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pg_payments" (
	"id" text PRIMARY KEY NOT NULL,
	"resident" text NOT NULL,
	"payment_type" text DEFAULT 'Monthly Rent' NOT NULL,
	"payment_date" timestamp with time zone NOT NULL,
	"amount" double precision NOT NULL,
	"payment_status" text DEFAULT 'Done' NOT NULL,
	"period_description" text DEFAULT '' NOT NULL,
	"payment_method" text NOT NULL,
	"receipt_url" text DEFAULT '' NOT NULL,
	"receipt_name" text DEFAULT '' NOT NULL,
	"receipt_file" jsonb,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recruitment_management" (
	"id" text PRIMARY KEY NOT NULL,
	"entry_date" timestamp with time zone DEFAULT now() NOT NULL,
	"candidate_name" text NOT NULL,
	"candidate_reference" text,
	"candidate_code" text,
	"email" text,
	"phone_number" text,
	"candidate_dob" timestamp with time zone,
	"gender" text,
	"marital_status" text,
	"religion" text,
	"address" text,
	"current_location" text,
	"branch" text DEFAULT 'Ahmedabad',
	"department" text,
	"candidate_post" text,
	"position_applied_for" text,
	"candidate_type" text DEFAULT 'Fresher' NOT NULL,
	"experience" text,
	"experience_type" text,
	"course" text,
	"college" text,
	"total_experience" text,
	"cv_url" text,
	"cv_file" jsonb,
	"stage" text DEFAULT 'Daily Candidates Update' NOT NULL,
	"status" text DEFAULT 'New candidates info' NOT NULL,
	"interview_score" text,
	"assessment_score" text,
	"score" double precision DEFAULT 0 NOT NULL,
	"total_questions" integer DEFAULT 30 NOT NULL,
	"percentage" double precision DEFAULT 0 NOT NULL,
	"color_category" text DEFAULT 'Pending' NOT NULL,
	"tab_switch_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"assessment_key" text,
	"interview_date" timestamp with time zone,
	"interview_time" text,
	"first_round_by" text,
	"second_round_by" text,
	"reply_status" text,
	"joining_date_provided" timestamp with time zone,
	"joining_time_provided" text,
	"candidate_joined_on" timestamp with time zone,
	"training_status" text,
	"training_start_date" timestamp with time zone,
	"training_duration_days" integer DEFAULT 8 NOT NULL,
	"training_extensions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"training_day8_notified" boolean DEFAULT false NOT NULL,
	"training_day8_notified_at" timestamp with time zone,
	"training_day8_decision" text DEFAULT 'Pending' NOT NULL,
	"probation_start_date" timestamp with time zone,
	"probation_duration_months" integer DEFAULT 3 NOT NULL,
	"probation_3_month_notified" boolean DEFAULT false NOT NULL,
	"probation_3_month_notified_at" timestamp with time zone,
	"probation_3_month_decision" text DEFAULT 'Pending' NOT NULL,
	"converted_user_id" text,
	"reporting_manager" text,
	"reference" text,
	"salary_structure" text,
	"incentive_structure" text,
	"first_mail_status" text,
	"final_mail_status" text,
	"pre_joining_status" text DEFAULT 'pending' NOT NULL,
	"pre_joining_sent_at" timestamp with time zone,
	"pre_joining_completed_at" timestamp with time zone,
	"pre_joining_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"remarks" text,
	"comments" text,
	"stage_notes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_candidates" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate_code" text NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"password" text NOT NULL,
	"mobile_number" text NOT NULL,
	"religion" text DEFAULT '' NOT NULL,
	"drive_location" text DEFAULT 'Ahmedabad' NOT NULL,
	"department" text DEFAULT '' NOT NULL,
	"position_applied_for" text NOT NULL,
	"assessment_key" text NOT NULL,
	"candidate_type" text DEFAULT 'Fresher' NOT NULL,
	"course" text DEFAULT '' NOT NULL,
	"college" text DEFAULT '' NOT NULL,
	"total_experience" text DEFAULT '' NOT NULL,
	"current_location" text DEFAULT '' NOT NULL,
	"cv_url" text DEFAULT '' NOT NULL,
	"cv_file" jsonb,
	"is_email_verified" boolean DEFAULT false NOT NULL,
	"verification_otp" text DEFAULT '' NOT NULL,
	"otp_expires_at" timestamp with time zone,
	"status" text DEFAULT 'Pending' NOT NULL,
	"score" double precision DEFAULT 0 NOT NULL,
	"total_questions" integer DEFAULT 50 NOT NULL,
	"percentage" double precision DEFAULT 0 NOT NULL,
	"color_category" text DEFAULT 'Pending' NOT NULL,
	"tab_switch_count" integer DEFAULT 0 NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"interview_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_candidates_candidate_code_unique" UNIQUE("candidate_code")
);
--> statement-breakpoint
CREATE TABLE "agreements" (
	"id" text PRIMARY KEY NOT NULL,
	"candidate" text,
	"employee" text,
	"recipient_type" text DEFAULT 'candidate' NOT NULL,
	"candidate_name" text NOT NULL,
	"candidate_email" text,
	"candidate_phone" text,
	"job_title" text,
	"department" text,
	"office_location" text DEFAULT 'Ahmedabad',
	"company_name" text DEFAULT 'Vahlay Consulting Inc.',
	"template_id" text NOT NULL,
	"template_name" text,
	"document_title" text,
	"template_content" text DEFAULT '' NOT NULL,
	"document_content" text DEFAULT '' NOT NULL,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"uploaded_documents" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"question_answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"signing_token" text NOT NULL,
	"pack_group_id" text,
	"pack_order" integer DEFAULT 0 NOT NULL,
	"candidate_has_signed" boolean DEFAULT false NOT NULL,
	"candidate_signature_image" text DEFAULT '' NOT NULL,
	"signed_at" timestamp with time zone,
	"signed_ip" text,
	"signed_user_agent" text,
	"manager_signature_image" text DEFAULT '' NOT NULL,
	"manager_name" text DEFAULT 'Harshad Prajapati (HR/Manger)',
	"pdf_url" text,
	"zip_download_url" text,
	"email_delivery" jsonb DEFAULT '{"sent":false}'::jsonb NOT NULL,
	"signed_confirmation_delivery" jsonb DEFAULT '{"sentToRecipient":false,"sentToAdmin":false}'::jsonb NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agreements_signing_token_unique" UNIQUE("signing_token")
);
--> statement-breakpoint
CREATE TABLE "profile_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"user" text NOT NULL,
	"field" text NOT NULL,
	"new_value" text NOT NULL,
	"old_value" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"admin_comment" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"members" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"admins" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"direct_key" text,
	"created_by" text NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_conversations_direct_key_unique" UNIQUE("direct_key")
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"conversation" text NOT NULL,
	"sender" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"type" text DEFAULT 'text' NOT NULL,
	"file_url" text DEFAULT '' NOT NULL,
	"file_name" text DEFAULT '' NOT NULL,
	"file_mime" text DEFAULT '' NOT NULL,
	"reply_to" text,
	"forwarded_from" text,
	"reactions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"recipient" text NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"type" text DEFAULT 'info' NOT NULL,
	"link" text DEFAULT '' NOT NULL,
	"read_at" timestamp with time zone,
	"created_by" text,
	"metadata" jsonb,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"actor" text,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"changes" jsonb,
	"metadata" jsonb,
	"request_id" text,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "roles_is_active_idx" ON "roles" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "roles_name_is_active_idx" ON "roles" USING btree ("name","is_active");--> statement-breakpoint
CREATE INDEX "departments_is_active_idx" ON "departments" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "users_role_active_deleted_idx" ON "users" USING btree ("role","is_active","deleted_at");--> statement-breakpoint
CREATE INDEX "users_department_idx" ON "users" USING btree ("department");--> statement-breakpoint
CREATE INDEX "users_joining_date_idx" ON "users" USING btree ("joining_date");--> statement-breakpoint
CREATE INDEX "users_probation_status_idx" ON "users" USING btree ("probation_status");--> statement-breakpoint
CREATE UNIQUE INDEX "attendances_user_date_uidx" ON "attendances" USING btree ("user","date");--> statement-breakpoint
CREATE INDEX "attendances_date_status_idx" ON "attendances" USING btree ("date","status");--> statement-breakpoint
CREATE INDEX "attendances_user_date_late_idx" ON "attendances" USING btree ("user","date","is_late_check_in");--> statement-breakpoint
CREATE INDEX "leaves_user_dates_idx" ON "leaves" USING btree ("user","start_date","end_date");--> statement-breakpoint
CREATE INDEX "leaves_status_created_idx" ON "leaves" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "break_logs_user_status_idx" ON "break_logs" USING btree ("user","status");--> statement-breakpoint
CREATE INDEX "break_logs_user_created_idx" ON "break_logs" USING btree ("user","created_at");--> statement-breakpoint
CREATE INDEX "break_requests_user_status_created_idx" ON "break_requests" USING btree ("user","status","created_at");--> statement-breakpoint
CREATE INDEX "tasks_assignee_status_due_idx" ON "tasks" USING btree ("assignee","status","due_date");--> statement-breakpoint
CREATE UNIQUE INDEX "work_reports_user_date_uidx" ON "work_reports" USING btree ("user","date");--> statement-breakpoint
CREATE INDEX "personal_reminders_user_status_remind_idx" ON "personal_reminders" USING btree ("user","status","remind_at");--> statement-breakpoint
CREATE INDEX "workspace_contents_kind_active_created_idx" ON "workspace_contents" USING btree ("kind","is_active","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payrolls_user_month_uidx" ON "payrolls" USING btree ("user","month");--> statement-breakpoint
CREATE INDEX "payrolls_month_status_idx" ON "payrolls" USING btree ("month","payment_status");--> statement-breakpoint
CREATE INDEX "expenses_stream_date_idx" ON "expenses" USING btree ("stream","date");--> statement-breakpoint
CREATE INDEX "expenses_user_idx" ON "expenses" USING btree ("user");--> statement-breakpoint
CREATE INDEX "expenses_resident_idx" ON "expenses" USING btree ("resident");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_configs_kind_stream_name_uidx" ON "expense_configs" USING btree ("kind","stream","name");--> statement-breakpoint
CREATE INDEX "pg_residents_status_idx" ON "pg_residents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "pg_payments_resident_idx" ON "pg_payments" USING btree ("resident");--> statement-breakpoint
CREATE INDEX "pg_payments_date_idx" ON "pg_payments" USING btree ("payment_date");--> statement-breakpoint
CREATE INDEX "pg_payments_status_idx" ON "pg_payments" USING btree ("payment_status");--> statement-breakpoint
CREATE INDEX "recruitment_stage_status_idx" ON "recruitment_management" USING btree ("stage","status");--> statement-breakpoint
CREATE INDEX "recruitment_status_interview_idx" ON "recruitment_management" USING btree ("status","interview_date");--> statement-breakpoint
CREATE INDEX "recruitment_email_idx" ON "recruitment_management" USING btree ("email");--> statement-breakpoint
CREATE INDEX "recruitment_converted_user_idx" ON "recruitment_management" USING btree ("converted_user_id");--> statement-breakpoint
CREATE INDEX "assessment_candidates_email_idx" ON "assessment_candidates" USING btree ("email");--> statement-breakpoint
CREATE INDEX "agreements_candidate_template_idx" ON "agreements" USING btree ("candidate","template_id");--> statement-breakpoint
CREATE INDEX "agreements_status_created_idx" ON "agreements" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "agreements_pack_group_idx" ON "agreements" USING btree ("pack_group_id");--> statement-breakpoint
CREATE INDEX "profile_requests_user_field_status_idx" ON "profile_requests" USING btree ("user","field","status");--> statement-breakpoint
CREATE INDEX "profile_requests_status_created_idx" ON "profile_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "chat_conversations_last_msg_idx" ON "chat_conversations" USING btree ("last_message_at");--> statement-breakpoint
CREATE INDEX "chat_messages_conversation_created_idx" ON "chat_messages" USING btree ("conversation","created_at");--> statement-breakpoint
CREATE INDEX "notifications_recipient_read_created_idx" ON "notifications" USING btree ("recipient","read_at","created_at");--> statement-breakpoint
CREATE INDEX "notifications_expires_at_idx" ON "notifications" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_created_idx" ON "audit_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");