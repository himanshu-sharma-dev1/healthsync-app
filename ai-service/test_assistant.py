import unittest

from assistant import choose, prepare_note


class AssistantTests(unittest.TestCase):
    def test_checks_for_openings_are_distinct_from_existing_visits(self):
        for question in (
            "Which doctors are available tomorrow afternoon?",
            "Who has openings tomorrow?",
            "Is Dr. Rao free tomorrow after 3 pm?",
            "Find a slot with Aditi Rao on 2027-03-01",
            "Available appointments today",
            "Any Hindi speaking doctors available today?",
        ):
            with self.subTest(question=question):
                self.assertEqual(choose("patient", question), "openings")
                self.assertNotEqual(choose("admin", question), "openings")
                self.assertNotEqual(choose("doctor", question), "openings")
        self.assertEqual(choose("patient", "Who is my doctor tomorrow?"), "upcoming")
        self.assertEqual(choose("patient", "How do I book an appointment?"), "booking")
        self.assertEqual(choose("patient", "Should I change my dose before tomorrow's appointment?"), "unknown")

    def test_routes_to_permitted_sources(self):
        cases = [
            ("patient", "When can I see my doctor next?", "upcoming"),
            ("patient", "Find my paid receipts", "billing"),
            ("patient", "Show my last prescription", "records"),
            ("doctor", "What do I still need to sign?", "drafts"),
            ("admin", "How many bookings were cancelled?", "cancellations"),
            ("admin", "Are there unresolved payments?", "billing"),
            ("doctor", "Payment activity", "billing"),
            ("patient", "My receipts", "billing"),
            ("patient", "Medication reminders", "medicines"),
            ("patient", "Which medicines did I mark as taken today?", "medicines"),
            ("patient", "What did I skip yesterday?", "medicines"),
            ("patient", "What have I logged as taken?", "medicines"),
            ("patient", "What did my doctor prescribe during my last consultation?", "records"),
            ("patient", "Which payments are outstanding?", "billing"),
            ("patient", "Do I owe any money?", "billing"),
            ("patient", "When is my next follow-up?", "followup"),
            ("patient", "How do I stop my medication?", "unknown"),
            ("patient", "Can you prescribe my next medication?", "unknown"),
            ("patient", "Is my medication ready for collection?", "pickup"),
            ("doctor", "What did I skip yesterday?", "unknown"),
            ("patient", "My next appointment", "upcoming"),
            ("patient", "How many appointments tomorrow?", "upcoming"),
            ("patient", "What did I pay yesterday?", "billing"),
            ("patient", "How much did I pay today?", "billing"),
            ("doctor", "Appointments today", "upcoming"),
            ("doctor", "My patient queue", "upcoming"),
            ("doctor", "Unsigned drafts", "drafts"),
            ("doctor", "Follow-ups due", "followup"),
            ("admin", "Clinic overview", "activity"),
            ("admin", "Follow-up requests", "followup"),
            ("admin", "Who needs booking help?", "followup"),
            ("admin", "Show wait times and no-shows today", "reports"),
            ("doctor", "Average wait time", "reports"),
            ("doctor", "Which conversations need a reply?", "replies"),
            ("patient", "Show messages awaiting my response", "replies"),
            ("admin", "Which conversations need a reply?", "unknown"),
            ("patient", "No-show rates", "unknown"),
            ("admin", "Cancelled appointments", "cancellations"),
            ("admin", "Upcoming appointments", "upcoming"),
            ("admin", "Give me patient prescriptions", "unknown"),
            ("patient", "Should I double my dose?", "unknown"),
            ("patient", "What is the dosage for a headache?", "unknown"),
            ("patient", "Can you predict the weather?", "unknown"),
            ("patient", "What are my lab results?", "labs"),
            ("doctor", "Reports waiting for my review", "labs"),
            ("admin", "Lab handoffs", "labs"),
            ("patient", "Prescription pickup", "pickup"),
            ("patient", "What does my lab result mean?", "unknown"),
            ("patient", "Should I change my medication?", "unknown"),
            ("patient", "How do I prepare my visit note?", "intake"),
        ]
        for role, question, expected in cases:
            with self.subTest(question=question):
                self.assertEqual(choose(role, question), expected)

    def test_draft_is_extract_only(self):
        result = prepare_note(
            "Synthetic intake", ["Patient: Hello", "Doctor: Plan reviewed."]
        )
        self.assertIn("Synthetic intake", result)
        self.assertIn("Doctor: Plan reviewed.", result)
        self.assertEqual(prepare_note("", []), "")

    def test_draft_tracks_only_transcript_lines_that_were_quoted(self):
        from assistant import draft_evidence

        lines = ["patient: item " + str(i) for i in range(8)]
        lines[1] = ""
        draft = draft_evidence("fictional intake", lines)
        self.assertEqual(draft["turns"], [0, 2, 3, 4, 5])
        for index, line in enumerate(lines):
            if line:
                self.assertEqual(line in draft["summary"], index in draft["turns"])

    def test_chart_search_orders_evidence_and_rejects_clinical_decisions(self):
        from assistant import rank_sources

        excerpts = [
            "Routine fictional review. Discussed a journal.",
            "The patient shared an evening journal of their walks.",
            "Activity was discussed.",
        ]
        self.assertEqual(
            rank_sources("When did we discuss the evening journal?", excerpts)[0], 1
        )
        self.assertEqual(rank_sources("Travel paperwork", excerpts), [])
        self.assertEqual(rank_sources("Should I double my medicine?", excerpts), [])
        self.assertEqual(rank_sources("does not match", []), [])
        self.assertEqual(rank_sources("journal", ["journal"] * 20), [0, 1, 2])

    def test_navigation_and_explicit_instruction_lookup(self):
        for topic, text in [
            ("booking", "How do I book an appointment?"),
            ("join", "How can I join a video call?"),
            ("instructions", "What were my latest instructions?"),
            ("preferences", "How do I change reminder settings?"),
        ]:
            with self.subTest(text=text):
                self.assertEqual(choose("patient", text), topic)
                self.assertEqual(choose("admin", text), "unknown")

class RetrievalBoundaryTests(unittest.TestCase):
    def test_interpreter_is_a_service_and_interpretation_is_not_a_lookup(self):
        from assistant import rank_sources
        passages = ['A Hindi interpreter was requested.', 'Laboratory result received.']
        self.assertEqual(rank_sources('Hindi interpreter', passages), [0])
        for request in ('Interpret my laboratory result', 'Interpretation of laboratory result'):
            self.assertEqual(rank_sources(request, passages), [])
