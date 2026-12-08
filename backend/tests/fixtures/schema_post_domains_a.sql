-- The schema of a real install at main @ 726cedd, the release with Domains phase A:
-- create_all plus apply_lightweight_migrations, dumped from sqlite_master. Generated, not
-- hand-written; used by test_domains_m3_migration.py as the database phase B upgrades.
CREATE TABLE app_settings (
	id INTEGER NOT NULL, 
	theme VARCHAR(20), 
	timer_sound_enabled BOOLEAN, 
	initial_seed_completed BOOLEAN, 
	default_target_role VARCHAR(200), 
	review_daily_cap INTEGER DEFAULT '20' NOT NULL, 
	text_size VARCHAR(10) DEFAULT 'standard' NOT NULL, 
	reduce_motion VARCHAR(10) DEFAULT 'system' NOT NULL, 
	shortcuts_enabled BOOLEAN DEFAULT '1' NOT NULL, 
	notification_triggers JSON, 
	display_name VARCHAR(100), 
	email VARCHAR(254), 
	PRIMARY KEY (id)
);
CREATE TABLE context_pack_pins (
	id INTEGER NOT NULL, 
	subject_id INTEGER, 
	learning_domain_id INTEGER, 
	pack_id VARCHAR(50) NOT NULL, 
	pack_version INTEGER NOT NULL, 
	origin VARCHAR(10) NOT NULL, 
	attached_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_context_pack_pins_one_context CHECK ((subject_id IS NULL) <> (learning_domain_id IS NULL)), 
	CONSTRAINT uq_context_pack_pins_subject UNIQUE (subject_id, pack_id), 
	CONSTRAINT uq_context_pack_pins_domain UNIQUE (learning_domain_id, pack_id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE CASCADE, 
	FOREIGN KEY(learning_domain_id) REFERENCES learning_domains (id) ON DELETE CASCADE
);
CREATE TABLE design_options (
	id INTEGER NOT NULL, 
	review_id INTEGER NOT NULL, 
	label VARCHAR(1) NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	summary TEXT NOT NULL, 
	flow JSON NOT NULL, 
	key_choices JSON NOT NULL, 
	holds_when TEXT NOT NULL, 
	breaks_when TEXT NOT NULL, 
	rough_cost TEXT NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(review_id) REFERENCES design_reviews (id) ON DELETE CASCADE
);
CREATE TABLE design_review_attempts (
	id INTEGER NOT NULL, 
	review_id INTEGER NOT NULL, 
	choice VARCHAR(10) NOT NULL, 
	justification TEXT NOT NULL, 
	grading_status VARCHAR(20) NOT NULL, 
	axis_verdict VARCHAR(20), 
	feedback TEXT, 
	time_spent_seconds INTEGER NOT NULL, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(review_id) REFERENCES design_reviews (id) ON DELETE CASCADE
);
CREATE TABLE design_reviews (
	id INTEGER NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	brief TEXT NOT NULL, 
	domain VARCHAR(50) NOT NULL, 
	difficulty VARCHAR(6) NOT NULL, 
	deciding_axis TEXT NOT NULL, 
	axis_label VARCHAR(60), 
	reveal TEXT NOT NULL, 
	elicit_answer TEXT NOT NULL, 
	concepts JSON NOT NULL, 
	created_at DATETIME, 
	PRIMARY KEY (id)
);
CREATE TABLE exam_answers (
	id INTEGER NOT NULL, 
	session_id INTEGER NOT NULL, 
	question_id INTEGER NOT NULL, 
	selected_option_ids JSON, 
	is_correct BOOLEAN, 
	time_spent_seconds INTEGER, 
	confidence_level VARCHAR(7), 
	reviewed_at DATETIME, 
	is_flagged BOOLEAN, 
	is_bookmarked BOOLEAN, 
	user_notes TEXT, 
	answered_at DATETIME, 
	first_answered_at DATETIME, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_exam_answer_session_question UNIQUE (session_id, question_id), 
	FOREIGN KEY(session_id) REFERENCES exam_sessions (id) ON DELETE CASCADE, 
	FOREIGN KEY(question_id) REFERENCES questions (id) ON DELETE CASCADE
);
CREATE TABLE exam_sessions (
	id INTEGER NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	exam_mode VARCHAR(17) NOT NULL, 
	status VARCHAR(11) NOT NULL, 
	certification VARCHAR(150), 
	session_kind VARCHAR(10) DEFAULT 'drill' NOT NULL, 
	subject_id INTEGER, 
	source VARCHAR(10) DEFAULT 'learner' NOT NULL, 
	total_questions INTEGER NOT NULL, 
	answered_questions INTEGER NOT NULL, 
	correct_count INTEGER NOT NULL, 
	score_percentage FLOAT, 
	passing_percentage FLOAT NOT NULL, 
	is_passed VARCHAR(10), 
	time_allowed_seconds INTEGER, 
	time_spent_seconds INTEGER NOT NULL, 
	current_question_index INTEGER NOT NULL, 
	question_ids_order JSON NOT NULL, 
	start_time DATETIME, 
	end_time DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE SET NULL
);
CREATE TABLE interview_questions (
	id INTEGER NOT NULL, 
	round_type VARCHAR(14) NOT NULL, 
	question_text TEXT NOT NULL, 
	category VARCHAR(150), 
	prepared_answer TEXT, 
	key_talking_points JSON, 
	is_ai_generated BOOLEAN DEFAULT '0' NOT NULL, 
	source_topic VARCHAR(200), 
	subject_id INTEGER, 
	learning_domain_id INTEGER, 
	source_ref VARCHAR(150), 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE SET NULL, 
	FOREIGN KEY(learning_domain_id) REFERENCES learning_domains (id) ON DELETE RESTRICT
);
CREATE TABLE interview_sessions (
	id INTEGER NOT NULL, 
	round_type VARCHAR(30) NOT NULL, 
	category VARCHAR(150), 
	question_ids JSON NOT NULL, 
	thinking_seconds INTEGER NOT NULL, 
	created_at DATETIME NOT NULL, 
	ended_at DATETIME, 
	PRIMARY KEY (id)
);
CREATE TABLE lab_journal_entries (
	id INTEGER NOT NULL, 
	entry_uid VARCHAR(64) NOT NULL, 
	pack_id VARCHAR(100) NOT NULL, 
	station VARCHAR(10) NOT NULL, 
	source VARCHAR(20) NOT NULL, 
	op VARCHAR(50) NOT NULL, 
	table_name VARCHAR(200), 
	result JSON NOT NULL, 
	attempt_uid VARCHAR(64), 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE learning_attempts (
	id INTEGER NOT NULL, 
	attempt_uid VARCHAR(64) NOT NULL, 
	subject_id INTEGER, 
	learning_domain_id INTEGER, 
	challenge_id VARCHAR(100) NOT NULL, 
	concept_id VARCHAR(100) NOT NULL, 
	scenario_fingerprint VARCHAR(1000) NOT NULL, 
	mode VARCHAR(20) NOT NULL, 
	started_at DATETIME NOT NULL, 
	committed_at DATETIME, 
	prediction VARCHAR(100), 
	completed_at DATETIME, 
	explanation_mechanisms JSON NOT NULL, 
	selected_alternative_ids JSON NOT NULL, 
	rubric_coverage JSON NOT NULL, 
	correct BOOLEAN, 
	transfer BOOLEAN, 
	hint_count INTEGER NOT NULL, 
	duration_ms INTEGER, 
	manipulation JSON, 
	observed JSON, 
	explanation_text TEXT, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE SET NULL, 
	FOREIGN KEY(learning_domain_id) REFERENCES learning_domains (id) ON DELETE RESTRICT
);
CREATE TABLE learning_domains (
	id INTEGER NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	description VARCHAR(300), 
	display_order INTEGER NOT NULL, 
	created_at DATETIME NOT NULL, 
	deleted_at DATETIME, 
	PRIMARY KEY (id)
);
CREATE TABLE llm_provider_config (
	id INTEGER NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	profile_key VARCHAR(50) NOT NULL, 
	base_url VARCHAR(500), 
	api_key_ref VARCHAR(200), 
	default_text_model VARCHAR(200), 
	default_audio_model VARCHAR(200), 
	default_embedding_model VARCHAR(200), 
	is_enabled BOOLEAN NOT NULL, 
	last_verified_at DATETIME, 
	last_verify_error TEXT, 
	last_latency_ms INTEGER, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE llm_task_binding (
	id INTEGER NOT NULL, 
	task VARCHAR(50) NOT NULL, 
	provider_config_id INTEGER, 
	model VARCHAR(200), 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(provider_config_id) REFERENCES llm_provider_config (id) ON DELETE SET NULL
);
CREATE TABLE practice_recordings (
	id INTEGER NOT NULL, 
	title VARCHAR(300) NOT NULL, 
	file_path VARCHAR(500) NOT NULL, 
	mime_type VARCHAR(100) NOT NULL, 
	duration_seconds INTEGER, 
	file_size_bytes INTEGER NOT NULL, 
	interview_question_id INTEGER, 
	session_id INTEGER, 
	plan_note TEXT, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(interview_question_id) REFERENCES interview_questions (id) ON DELETE SET NULL, 
	FOREIGN KEY(session_id) REFERENCES interview_sessions (id) ON DELETE SET NULL
);
CREATE TABLE question_options (
	id INTEGER NOT NULL, 
	question_id INTEGER NOT NULL, 
	option_text TEXT NOT NULL, 
	is_correct BOOLEAN NOT NULL, 
	explanation_why_incorrect TEXT, 
	order_index INTEGER, 
	match_target TEXT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(question_id) REFERENCES questions (id) ON DELETE CASCADE
);
CREATE TABLE questions (
	id INTEGER NOT NULL, 
	text TEXT NOT NULL, 
	question_type VARCHAR(15) NOT NULL, 
	difficulty VARCHAR(6) NOT NULL, 
	domain VARCHAR(150) NOT NULL, 
	topic VARCHAR(150) NOT NULL, 
	subtopic VARCHAR(150), 
	certification VARCHAR(150) NOT NULL, 
	source VARCHAR(200), 
	subject_id INTEGER, 
	tags JSON, 
	code_snippet TEXT, 
	case_study_text TEXT, 
	image_url VARCHAR(500), 
	explanation TEXT, 
	reference_url VARCHAR(500), 
	is_reviewed BOOLEAN DEFAULT '0' NOT NULL, 
	created_at DATETIME, 
	updated_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE SET NULL
);
CREATE TABLE recording_analyses (
	id INTEGER NOT NULL, 
	recording_id INTEGER NOT NULL, 
	provider VARCHAR(50), 
	transcript TEXT, 
	communication_scores JSON, 
	filler_word_count INTEGER, 
	summary TEXT, 
	content_scores JSON, 
	content_summary TEXT, 
	answer_comparison JSON, 
	analysis_status VARCHAR(20) NOT NULL, 
	analysis_error TEXT, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(recording_id) REFERENCES practice_recordings (id) ON DELETE CASCADE
);
CREATE TABLE review_checks (
	id INTEGER NOT NULL, 
	answer_id INTEGER NOT NULL, 
	question_id INTEGER NOT NULL, 
	selected_option_ids JSON, 
	passed BOOLEAN NOT NULL, 
	confidence_level VARCHAR(7), 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(answer_id) REFERENCES exam_answers (id) ON DELETE CASCADE, 
	FOREIGN KEY(question_id) REFERENCES questions (id) ON DELETE CASCADE
);
CREATE TABLE roadmap_phases (
	id INTEGER NOT NULL, 
	roadmap_id INTEGER NOT NULL, 
	name VARCHAR(250) NOT NULL, 
	order_index INTEGER NOT NULL, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(roadmap_id) REFERENCES roadmaps (id) ON DELETE CASCADE
);
CREATE TABLE roadmap_resources (
	id INTEGER NOT NULL, 
	roadmap_id INTEGER NOT NULL, 
	title VARCHAR(250) NOT NULL, 
	order_index INTEGER NOT NULL, 
	columns JSON, 
	rows JSON, 
	purpose VARCHAR(10) DEFAULT 'reference' NOT NULL, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(roadmap_id) REFERENCES roadmaps (id) ON DELETE CASCADE
);
CREATE TABLE roadmap_topics (
	id INTEGER NOT NULL, 
	roadmap_id INTEGER NOT NULL, 
	phase_id INTEGER NOT NULL, 
	order_index INTEGER NOT NULL, 
	title VARCHAR(300) NOT NULL, 
	learning_objective TEXT, 
	success_criteria TEXT, 
	estimated_hours FLOAT, 
	status VARCHAR(11) NOT NULL, 
	progress_percentage INTEGER NOT NULL, 
	started_at DATETIME, 
	completed_at DATETIME, 
	evidence_notes TEXT, 
	created_at DATETIME, 
	updated_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(roadmap_id) REFERENCES roadmaps (id) ON DELETE CASCADE, 
	FOREIGN KEY(phase_id) REFERENCES roadmap_phases (id) ON DELETE CASCADE
);
CREATE TABLE roadmaps (
	id INTEGER NOT NULL, 
	title VARCHAR(250) NOT NULL, 
	description TEXT, 
	source_filename VARCHAR(300), 
	subject_id INTEGER, 
	start_date DATE, 
	weekly_hours_budget FLOAT, 
	is_archived BOOLEAN DEFAULT '0' NOT NULL, 
	sheet_layout JSON, 
	created_at DATETIME, 
	updated_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE SET NULL
);
CREATE TABLE role_diagnostic_attempts (
	id INTEGER NOT NULL, 
	role_id INTEGER NOT NULL, 
	taken_at DATETIME NOT NULL, 
	lens VARCHAR(10) NOT NULL, 
	items JSON NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(role_id) REFERENCES roles (id) ON DELETE CASCADE
);
CREATE TABLE role_requirements (
	id INTEGER NOT NULL, 
	role_id INTEGER NOT NULL, 
	order_index INTEGER NOT NULL, 
	text TEXT NOT NULL, 
	kind VARCHAR(10) NOT NULL, 
	subject_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(role_id) REFERENCES roles (id) ON DELETE CASCADE, 
	FOREIGN KEY(subject_id) REFERENCES subjects (id) ON DELETE SET NULL
);
CREATE TABLE roles (
	id INTEGER NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	interview_date DATE, 
	job_description TEXT NOT NULL, 
	lens VARCHAR(10) NOT NULL, 
	is_archived BOOLEAN NOT NULL, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id)
);
CREATE TABLE schema_migrations (
	name VARCHAR(100) NOT NULL, 
	applied_at DATETIME NOT NULL, 
	detail JSON, 
	PRIMARY KEY (name)
);
CREATE TABLE seeded_content (
	id INTEGER NOT NULL, 
	namespace VARCHAR(50) NOT NULL, 
	content_key TEXT NOT NULL, 
	seeded_at DATETIME, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_seeded_content_namespace_key UNIQUE (namespace, content_key)
);
CREATE TABLE spaced_repetition (
	id INTEGER NOT NULL, 
	question_id INTEGER NOT NULL, 
	repetition INTEGER NOT NULL, 
	interval_days INTEGER NOT NULL, 
	ease_factor FLOAT NOT NULL, 
	last_reviewed_at DATETIME, 
	next_review_date DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (question_id), 
	FOREIGN KEY(question_id) REFERENCES questions (id) ON DELETE CASCADE
);
CREATE TABLE subject_content_packs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    subject_id INTEGER NOT NULL
                        REFERENCES subjects(id) ON DELETE CASCADE,
                    pack_id VARCHAR(50) NOT NULL,
                    pack_version INTEGER NOT NULL,
                    attached_at DATETIME NOT NULL
                );
CREATE TABLE subjects (
	id INTEGER NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	slug VARCHAR(80) NOT NULL, 
	kind VARCHAR(13) NOT NULL, 
	certification VARCHAR(150), 
	pass_mark FLOAT, 
	exam_question_count INTEGER, 
	exam_minutes INTEGER, 
	description VARCHAR(300), 
	target_exam_date DATE, 
	is_archived BOOLEAN DEFAULT '0' NOT NULL, 
	display_order INTEGER NOT NULL, 
	created_at DATETIME, 
	learning_domain_id INTEGER, 
	PRIMARY KEY (id), 
	UNIQUE (name), 
	FOREIGN KEY(learning_domain_id) REFERENCES learning_domains (id) ON DELETE SET NULL
);
CREATE TABLE system_design_attempts (
	id INTEGER NOT NULL, 
	prompt_id INTEGER NOT NULL, 
	answer_text TEXT NOT NULL, 
	sections JSON, 
	target_role VARCHAR(200), 
	overall_score FLOAT, 
	category_scores JSON, 
	strengths JSON, 
	improvements JSON, 
	summary TEXT, 
	grading_status VARCHAR(20) NOT NULL, 
	grading_error TEXT, 
	time_spent_seconds INTEGER, 
	created_at DATETIME, 
	PRIMARY KEY (id), 
	FOREIGN KEY(prompt_id) REFERENCES system_design_prompts (id) ON DELETE CASCADE
);
CREATE TABLE system_design_drafts (
	id INTEGER NOT NULL, 
	prompt_id INTEGER NOT NULL, 
	answer_text TEXT NOT NULL, 
	sections JSON, 
	target_role VARCHAR(200), 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(prompt_id) REFERENCES system_design_prompts (id) ON DELETE CASCADE
);
CREATE TABLE system_design_prompts (
	id INTEGER NOT NULL, 
	title VARCHAR(300) NOT NULL, 
	prompt_text TEXT NOT NULL, 
	category VARCHAR(150) NOT NULL, 
	difficulty VARCHAR(6) NOT NULL, 
	is_ai_generated BOOLEAN DEFAULT '0' NOT NULL, 
	source_topic VARCHAR(200), 
	created_at DATETIME, 
	PRIMARY KEY (id)
);
CREATE TABLE topic_demonstrations (
	id INTEGER NOT NULL, 
	topic_id INTEGER NOT NULL, 
	response_text TEXT NOT NULL, 
	self_grade VARCHAR(10) NOT NULL, 
	repetition INTEGER NOT NULL, 
	interval_days INTEGER NOT NULL, 
	ease_factor FLOAT NOT NULL, 
	next_recheck_at DATETIME NOT NULL, 
	created_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(topic_id) REFERENCES roadmap_topics (id) ON DELETE CASCADE
);
CREATE TABLE topic_guide_sections (
	id INTEGER NOT NULL, 
	topic_id INTEGER NOT NULL, 
	order_index INTEGER NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	body TEXT NOT NULL, 
	example TEXT, 
	common_mistake TEXT, 
	check_question TEXT, 
	check_answer TEXT, 
	source VARCHAR(10) NOT NULL, 
	generated_by VARCHAR(200), 
	edited_at DATETIME, 
	read_at DATETIME, 
	created_at DATETIME NOT NULL, 
	updated_at DATETIME NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(topic_id) REFERENCES roadmap_topics (id) ON DELETE CASCADE
);
CREATE INDEX ix_context_pack_pins_id ON context_pack_pins (id);
CREATE INDEX ix_context_pack_pins_learning_domain_id ON context_pack_pins (learning_domain_id);
CREATE INDEX ix_context_pack_pins_subject_id ON context_pack_pins (subject_id);
CREATE INDEX ix_design_options_id ON design_options (id);
CREATE INDEX ix_design_options_review_id ON design_options (review_id);
CREATE INDEX ix_design_review_attempts_id ON design_review_attempts (id);
CREATE INDEX ix_design_review_attempts_review_id ON design_review_attempts (review_id);
CREATE INDEX ix_design_reviews_axis_label ON design_reviews (axis_label);
CREATE INDEX ix_design_reviews_domain ON design_reviews (domain);
CREATE INDEX ix_design_reviews_id ON design_reviews (id);
CREATE INDEX ix_exam_answers_first_answered_at ON exam_answers (first_answered_at);
CREATE INDEX ix_exam_answers_id ON exam_answers (id);
CREATE INDEX ix_exam_answers_question_id ON exam_answers (question_id);
CREATE INDEX ix_exam_sessions_id ON exam_sessions (id);
CREATE INDEX ix_exam_sessions_session_kind ON exam_sessions (session_kind);
CREATE INDEX ix_exam_sessions_source ON exam_sessions (source);
CREATE INDEX ix_exam_sessions_subject_id ON exam_sessions (subject_id);
CREATE INDEX ix_interview_questions_id ON interview_questions (id);
CREATE INDEX ix_interview_questions_learning_domain_id ON interview_questions (learning_domain_id);
CREATE INDEX ix_interview_questions_round_type ON interview_questions (round_type);
CREATE INDEX ix_interview_questions_subject_id ON interview_questions (subject_id);
CREATE INDEX ix_interview_sessions_id ON interview_sessions (id);
CREATE INDEX ix_lab_journal_entries_created_at ON lab_journal_entries (created_at);
CREATE UNIQUE INDEX ix_lab_journal_entries_entry_uid ON lab_journal_entries (entry_uid);
CREATE INDEX ix_lab_journal_entries_id ON lab_journal_entries (id);
CREATE INDEX ix_lab_journal_entries_pack_id ON lab_journal_entries (pack_id);
CREATE UNIQUE INDEX ix_learning_attempts_attempt_uid ON learning_attempts (attempt_uid);
CREATE INDEX ix_learning_attempts_challenge_id ON learning_attempts (challenge_id);
CREATE INDEX ix_learning_attempts_concept_id ON learning_attempts (concept_id);
CREATE INDEX ix_learning_attempts_id ON learning_attempts (id);
CREATE INDEX ix_learning_attempts_learning_domain_id ON learning_attempts (learning_domain_id);
CREATE INDEX ix_learning_attempts_subject_id ON learning_attempts (subject_id);
CREATE INDEX ix_learning_domains_id ON learning_domains (id);
CREATE INDEX ix_llm_provider_config_id ON llm_provider_config (id);
CREATE UNIQUE INDEX ix_llm_provider_config_name ON llm_provider_config (name);
CREATE INDEX ix_llm_task_binding_id ON llm_task_binding (id);
CREATE INDEX ix_llm_task_binding_provider_config_id ON llm_task_binding (provider_config_id);
CREATE UNIQUE INDEX ix_llm_task_binding_task ON llm_task_binding (task);
CREATE INDEX ix_practice_recordings_id ON practice_recordings (id);
CREATE INDEX ix_practice_recordings_interview_question_id ON practice_recordings (interview_question_id);
CREATE INDEX ix_practice_recordings_session_id ON practice_recordings (session_id);
CREATE INDEX ix_question_options_id ON question_options (id);
CREATE INDEX ix_question_options_question_id ON question_options (question_id);
CREATE INDEX ix_questions_certification ON questions (certification);
CREATE INDEX ix_questions_domain ON questions (domain);
CREATE INDEX ix_questions_id ON questions (id);
CREATE INDEX ix_questions_subject_id ON questions (subject_id);
CREATE INDEX ix_questions_subtopic ON questions (subtopic);
CREATE INDEX ix_questions_topic ON questions (topic);
CREATE INDEX ix_recording_analyses_id ON recording_analyses (id);
CREATE UNIQUE INDEX ix_recording_analyses_recording_id ON recording_analyses (recording_id);
CREATE INDEX ix_review_checks_answer_id ON review_checks (answer_id);
CREATE INDEX ix_review_checks_created_at ON review_checks (created_at);
CREATE INDEX ix_review_checks_id ON review_checks (id);
CREATE INDEX ix_roadmap_phases_id ON roadmap_phases (id);
CREATE INDEX ix_roadmap_phases_roadmap_id ON roadmap_phases (roadmap_id);
CREATE INDEX ix_roadmap_resources_id ON roadmap_resources (id);
CREATE INDEX ix_roadmap_resources_roadmap_id ON roadmap_resources (roadmap_id);
CREATE INDEX ix_roadmap_topics_id ON roadmap_topics (id);
CREATE INDEX ix_roadmap_topics_phase_id ON roadmap_topics (phase_id);
CREATE INDEX ix_roadmap_topics_roadmap_id ON roadmap_topics (roadmap_id);
CREATE INDEX ix_roadmap_topics_status ON roadmap_topics (status);
CREATE INDEX ix_roadmaps_id ON roadmaps (id);
CREATE INDEX ix_roadmaps_subject_id ON roadmaps (subject_id);
CREATE INDEX ix_role_diagnostic_attempts_id ON role_diagnostic_attempts (id);
CREATE INDEX ix_role_diagnostic_attempts_role_id ON role_diagnostic_attempts (role_id);
CREATE INDEX ix_role_requirements_id ON role_requirements (id);
CREATE INDEX ix_role_requirements_role_id ON role_requirements (role_id);
CREATE INDEX ix_role_requirements_subject_id ON role_requirements (subject_id);
CREATE INDEX ix_roles_id ON roles (id);
CREATE INDEX ix_seeded_content_id ON seeded_content (id);
CREATE INDEX ix_seeded_content_namespace ON seeded_content (namespace);
CREATE INDEX ix_spaced_repetition_id ON spaced_repetition (id);
CREATE INDEX ix_spaced_repetition_next_review_date ON spaced_repetition (next_review_date);
CREATE INDEX ix_subjects_certification ON subjects (certification);
CREATE INDEX ix_subjects_id ON subjects (id);
CREATE INDEX ix_subjects_learning_domain_id ON subjects (learning_domain_id);
CREATE UNIQUE INDEX ix_subjects_slug ON subjects (slug);
CREATE INDEX ix_system_design_attempts_id ON system_design_attempts (id);
CREATE INDEX ix_system_design_attempts_prompt_id ON system_design_attempts (prompt_id);
CREATE INDEX ix_system_design_drafts_id ON system_design_drafts (id);
CREATE UNIQUE INDEX ix_system_design_drafts_prompt_id ON system_design_drafts (prompt_id);
CREATE INDEX ix_system_design_prompts_category ON system_design_prompts (category);
CREATE INDEX ix_system_design_prompts_id ON system_design_prompts (id);
CREATE INDEX ix_topic_demonstrations_id ON topic_demonstrations (id);
CREATE INDEX ix_topic_demonstrations_topic_id ON topic_demonstrations (topic_id);
CREATE INDEX ix_topic_guide_sections_id ON topic_guide_sections (id);
CREATE INDEX ix_topic_guide_sections_topic_id ON topic_guide_sections (topic_id);
CREATE UNIQUE INDEX uq_exam_answer_session_question ON exam_answers (session_id, question_id);
CREATE UNIQUE INDEX uq_interview_questions_source ON interview_questions (source_ref, subject_id);
CREATE UNIQUE INDEX uq_interview_questions_source_domain ON interview_questions (source_ref, learning_domain_id) WHERE learning_domain_id IS NOT NULL;
CREATE UNIQUE INDEX uq_learning_domains_live_name ON learning_domains (lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_subject_content_pack ON subject_content_packs (subject_id, pack_id);
CREATE TRIGGER trg_interview_questions_one_context_insert BEFORE INSERT ON interview_questions WHEN NEW.subject_id IS NOT NULL AND NEW.learning_domain_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'interview_questions: a row belongs to a Track or a Domain, never both'); END;
CREATE TRIGGER trg_interview_questions_one_context_update BEFORE UPDATE OF subject_id, learning_domain_id ON interview_questions WHEN NEW.subject_id IS NOT NULL AND NEW.learning_domain_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'interview_questions: a row belongs to a Track or a Domain, never both'); END;
CREATE TRIGGER trg_learning_attempts_one_context_insert BEFORE INSERT ON learning_attempts WHEN NEW.subject_id IS NOT NULL AND NEW.learning_domain_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'learning_attempts: a row belongs to a Track or a Domain, never both'); END;
CREATE TRIGGER trg_learning_attempts_one_context_update BEFORE UPDATE OF subject_id, learning_domain_id ON learning_attempts WHEN NEW.subject_id IS NOT NULL AND NEW.learning_domain_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'learning_attempts: a row belongs to a Track or a Domain, never both'); END;
