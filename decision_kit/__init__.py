"""
decision_kit - orchestrate gemini-decision-1 decisions

    questions.py  build questions        yes_no, pick_one, rate
    client.py     call the API           DecisionClient, file_input, labeled_text
    answers.py    read the reply         YesNoAnswer, ChoiceAnswer, ScoreAnswer
    gates.py      when to trust it       is_sure, all_sure, alarm, Lines
    flow.py       chain decisions        DecisionFlow, AskStep, RuleStep, Outcome
    hybrid.py     teacher -> student     TeacherStudent, Student
    audit.py      keep a record          AuditLog
"""

from .answers import AnswerFormatError, ChoiceAnswer, ScoreAnswer, YesNoAnswer
from .audit import AuditLog
from .client import Decision, DecisionClient, DecisionError, Usage, file_input, labeled_text
from .flow import (HUMAN_REVIEW, AskStep, DecisionFlow, FlowResult, FlowState, Outcome, RuleStep,
                   cost_summary, done, human, outcome_counts, results_table)
from .gates import AUTO_LINE, Lines, alarm, all_sure, is_sure, sure_no, sure_yes
from .hybrid import Scoreboard, Student, TeacherStudent
from .questions import Question, describe, pick_one, rate, yes_no

__all__ = [
    "AnswerFormatError", "ChoiceAnswer", "ScoreAnswer", "YesNoAnswer",
    "AuditLog",
    "Decision", "DecisionClient", "DecisionError", "Usage", "file_input", "labeled_text",
    "HUMAN_REVIEW", "AskStep", "DecisionFlow", "FlowResult", "FlowState", "Outcome", "RuleStep",
    "cost_summary", "done", "human", "outcome_counts", "results_table",
    "AUTO_LINE", "Lines", "alarm", "all_sure", "is_sure", "sure_no", "sure_yes",
    "Scoreboard", "Student", "TeacherStudent",
    "Question", "describe", "pick_one", "rate", "yes_no",
]
