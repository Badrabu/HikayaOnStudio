# Gemini Omni motion dialect

Model this app calls: `gemini-omni-1.2-flash`.

Sources, read 2 Dec 2026:

- https://aistudio.google.com/docs/omni
- https://deepmind.google/models/gemini-omni/prompt-guide/
- https://github.com/google-gemini/gemini-skills/blob/main/skills/gemini-omni-flash-api/SKILL.md

Rules used for hero shots:

1. Say “Use this image as the starting frame.” Do not use `<FIRST_FRAME>` tags.
2. Ask for “One continuous shot, no scene cuts.” Omni otherwise invents extra shots inside a 6-second clip.
3. Name one camera move: push in, pull back, pan, or tilt.
4. Keep subject motion small: cloth, dust, water, light. Ask the clip to keep wardrobe and silhouettes.
5. Duration stays 3–6 seconds. Omni can go longer, and the addendum says up to 15 seconds, but this studio’s Arabic line is 10–14 words so it fits one 6-second clip. A longer clip would force the narration to be sped up or looped.

Non-hero shots do not get this Omni paragraph. They get the same camera move for the free Ken Burns preview.
