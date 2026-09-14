"""
Nomadic Compass: Multidisciplinary Learning Sciences Domain Taxonomy
Master Specification v2.5.0 - Chapter 5 (Extended for Psychology & Heutagogy)

Taxonomy Categories:
1. neuroscience: Cognitive neuroscience, synaptic plasticity, attention networks, cognitive fatigue.
2. cognitive_psychology: Working memory, Cognitive Load Theory (Sweller), retrieval practice, schema acquisition.
3. educational_psychology: Scaffolding, formative feedback, mastery learning, desirable difficulties (Bjork).
4. affective_psychology (Ngroso): Emotional regulation, learning anxiety, Self-Determination Theory (Deci & Ryan), Growth Mindset.
5. heutagogy (Nglakoni): Self-determined learning, double-loop learning, reflective action, learner agency.
"""

from enum import Enum
from typing import Dict, List, Tuple, Any


class LearningDomain(str, Enum):
    ALL = "all"
    NEUROSCIENCE = "neuroscience"
    COGNITIVE_PSYCHOLOGY = "cognitive_psychology"
    EDUCATIONAL_PSYCHOLOGY = "educational_psychology"
    AFFECTIVE_PSYCHOLOGY = "affective_psychology"
    HEUTAGOGY = "heutagogy"


DOMAIN_METADATA: Dict[LearningDomain, Dict[str, Any]] = {
    LearningDomain.NEUROSCIENCE: {
        "title": "Neurosains Kognitif",
        "keywords": [
            "synaptic plasticity",
            "prefrontal cortex",
            "memory consolidation",
            "neuroplasticity",
            "hippocampus",
            "dopaminergic pathways",
            "sleep consolidation",
        ],
        "description": "Bukti empiris biologis mengenai fungsi saraf, plastisitas sinaps, dan konsolidasi memori.",
    },
    LearningDomain.COGNITIVE_PSYCHOLOGY: {
        "title": "Psikologi Kognitif",
        "keywords": [
            "cognitive load theory",
            "working memory capacity",
            "retrieval practice effect",
            "spacing effect",
            "dual coding theory",
            "chunking",
            "schema building",
        ],
        "description": "Riset tentang arsitektur kognitif manusia, batasan memori kerja, dan pengolahan informasi.",
    },
    LearningDomain.EDUCATIONAL_PSYCHOLOGY: {
        "title": "Psikologi Pendidikan",
        "keywords": [
            "desirable difficulties",
            "formative assessment",
            "zone of proximal development",
            "scaffolding",
            "mastery learning",
            "self-regulated learning",
        ],
        "description": "Prinsip pedagogis terapan untuk merancang pengalaman belajar mandiri yang efektif.",
    },
    LearningDomain.AFFECTIVE_PSYCHOLOGY: {
        "title": "Psikologi Afektif & Refleksi (Ngroso)",
        "keywords": [
            "self-determination theory",
            "intrinsic motivation",
            "growth mindset",
            "academic anxiety",
            "emotional regulation",
            "self-compassion",
            "psychological safety",
        ],
        "description": "Dimensi rasa (Ngroso), refleksi emosi, kenyamanan psikologis, dan motivasi intrinsik pembelajar.",
    },
    LearningDomain.HEUTAGOGY: {
        "title": "Heutagogi & Tindakan Nyata (Nglakoni)",
        "keywords": [
            "heutagogy",
            "self-determined learning",
            "double-loop learning",
            "learner agency",
            "metacognitive reflection",
            "action proof",
        ],
        "description": "Filosofi belajar mandiri otonom yang memadukan pemahaman, refleksi, dan pembuktian karya nyata (Tri-Nga).",
    },
}


def classify_query_domain(query: str) -> LearningDomain:
    """
    Classifies a user query into the most relevant learning science domain
    based on semantic keyword heuristics.
    """
    q_lower = query.lower()

    # Affective / Emotional / Ngroso heuristics
    if any(k in q_lower for k in [
        "cemas", "takut", "malas", "motivasi", "jenuh", "burnout", "emosi",
        "ngroso", "ragu", "lelah", "stres", "mindset", "percaya diri"
    ]):
        return LearningDomain.AFFECTIVE_PSYCHOLOGY

    # Cognitive psychology heuristics
    if any(k in q_lower for k in [
        "lupa", "ingat", "retrieval", "recall", "beban kognitif", "cognitive load",
        "memori kerja", "working memory", "jarak review", "spaced", "chunking"
    ]):
        return LearningDomain.COGNITIVE_PSYCHOLOGY

    # Heutagogy / Action heuristics
    if any(k in q_lower for k in [
        "praktik", "aksi", "karya", "proyek", "nglakoni", "mandiri", "otonom", "heutagogi"
    ]):
        return LearningDomain.HEUTAGOGY

    # Educational psychology heuristics
    if any(k in q_lower for k in [
        "kurikulum", "scaffolding", "metode belajar", "guru", "pamong", "evaluasi"
    ]):
        return LearningDomain.EDUCATIONAL_PSYCHOLOGY

    # Neuroscience heuristics
    if any(k in q_lower for k in [
        "otak", "sinaps", "neuron", "biologis", "dopamin", "korteks", "neuro"
    ]):
        return LearningDomain.NEUROSCIENCE

    return LearningDomain.ALL


def enrich_search_query(query: str, target_domain: LearningDomain = LearningDomain.ALL) -> Tuple[str, List[str]]:
    """
    Enriches the raw user query with multidisciplinary academic terms
    to ensure external search retrieves balanced research evidence
    (both empirical neuroscience and psychological/heutagogical theories).

    Returns:
        (enriched_query_string, relevant_keywords_list)
    """
    detected_domain = target_domain if target_domain != LearningDomain.ALL else classify_query_domain(query)
    meta = DOMAIN_METADATA.get(detected_domain, {})
    keywords = meta.get("keywords", [])[:3]

    if keywords:
        enriched = f"{query} {' '.join(keywords)}"
    else:
        enriched = f"{query} learning sciences cognitive psychology"

    return enriched, keywords
