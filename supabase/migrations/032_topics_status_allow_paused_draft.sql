-- Fix CHECK constraint on topics.status to include 'paused' and 'draft'
-- This allows the activation flow to pause other topics and restore archived topics
-- without silent constraint violations that caused "bentrok active topik".

ALTER TABLE topics DROP CONSTRAINT IF EXISTS topics_status_check;
ALTER TABLE topics ADD CONSTRAINT topics_status_check CHECK (status IN ('active','paused','draft','mastered','archived'));

-- Note: default remains 'active' so newly created topics are immediately active per UX requirement.
-- The activation flow (activateTopic) will pause other active topics before setting the new one active.