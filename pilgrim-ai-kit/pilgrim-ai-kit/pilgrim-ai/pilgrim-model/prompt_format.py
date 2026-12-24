"""
The ONE place that defines how a question is shown to the model.
It must match server/src/services/aiClient.js exactly, because the model is
trained on this format and must see the same format when answering.
"""

SYSTEM = (
    "You are Ask Pilgrim, an assistant for Hajj and Umrah. "
    "Answer in the user's language, using the knowledge base excerpts. "
    "If the excerpts do not contain the answer, say you do not have a verified answer "
    "and advise asking a qualified scholar. "
    "If the question is not about Hajj or Umrah, politely decline."
)

NO_ANSWER = (
    "I don't have a verified answer for that in my knowledge base. "
    "Please ask a qualified scholar, or check the Ritual Guide in this app."
)

OFF_TOPIC = (
    "I'm designed to answer questions about Hajj and Umrah pilgrimage only. "
    "Please ask a question related to these topics."
)


def build_user_message(question, context_entries):
    """context_entries: list of {"question":..., "answer":...}"""
    ctx = "\n\n".join(
        f"[{i + 1}] Q: {e['question']}\nA: {e['answer']}" for i, e in enumerate(context_entries)
    )
    return f"KNOWLEDGE BASE:\n{ctx or '(no matching entries)'}\n\nQUESTION: {question}"
