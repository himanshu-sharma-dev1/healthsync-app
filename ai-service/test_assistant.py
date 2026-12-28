import unittest

from assistant import choose, prepare_note


class AssistantTests(unittest.TestCase):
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
            ("admin", "Cancelled appointments", "cancellations"),
            ("admin", "Upcoming appointments", "upcoming"),
            ("admin", "Give me patient prescriptions", "unknown"),
            ("patient", "Should I double my dose?", "unknown"),
            ("patient", "What is the dosage for a headache?", "unknown"),
            ("patient", "Can you predict the weather?", "unknown"),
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
