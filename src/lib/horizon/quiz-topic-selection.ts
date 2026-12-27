/**
 * Selector deterministik untuk topicId kuis Active Recall yang dibuka dari
 * bilah kanan (drawer Brankas Pengetahuan di dashboard).
 *
 * Prioritas: topicId item yang diklik > topicId topik aktif dashboard > undefined
 * (biarkan server memilih topik aktif terbaru). Tidak pernah memakai kartu
 * fading/preserved pertama sebagai fallback karena kartu vault dapat berasal
 * dari topik lama milik learner yang sama.
 */
export function resolveRecallQuizTopicId(input: {
  clickedTopicId?: string | null;
  activeTopicId?: string | null;
}): string | undefined {
  return input.clickedTopicId || input.activeTopicId || undefined;
}
