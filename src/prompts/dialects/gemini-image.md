# Gemini image dialect

Model this app calls: `gemini-3.1-flash-lite-image`.

Sources, read 2 Dec 2026:

- https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/capabilities/gemini-image-generation-best-practices
- https://developers.googleblog.com/how-to-prompt-gemini-2-5-flash-image-generation-for-the-best-results/
- https://blog.google/products-and-platforms/products/gemini/image-generation-prompting-tips/

Rules used by the prompt director:

1. Write one narrative paragraph. Do not send a keyword list.
2. Open with “Create an image of” so the model returns a picture.
3. Order: shot size, subject, action, setting, light, composition, aspect ratio 16:9.
4. Say what should be in the frame. The series style lock already ends every prompt with the no-text line this studio requires.
5. Copy a locked character description word for word. Do not paraphrase wardrobe.
6. This studio does not call Nano Banana, Seedream, or GPT Image, so those dialect files are not included.
