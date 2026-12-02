# Story file v1

A story file is the structured source for a Hikaya episode. Paste prose and the app can turn it into this file, or upload the JSON yourself. Image and video calls start only after the file validates and you choose **Use this story**.

Required:

- `title`
- at least one chapter, and that chapter needs at least one beat with `text`

Everything else is optional. Empty optional fields stay empty. A later prompt step can fill them and must mark those additions with `"source": "ai"`.

```json
{
  "version": 1,
  "title": "string",
  "logline": "string",
  "genrePreset": "islamic-parable",
  "language": "en",
  "targetMinutes": 3,
  "audience": "string",
  "tone": "string",
  "style": {
    "lookName": "string",
    "palette": ["string"],
    "lens": "string",
    "filmStock": "string",
    "lighting": "string",
    "era": "string",
    "references": ["string"]
  },
  "characters": [
    {
      "id": "string",
      "name": "string",
      "role": "string",
      "age": "string",
      "build": "string",
      "face": "string",
      "hair": "string",
      "skin": "string",
      "wardrobe": ["string"],
      "posture": "string",
      "voiceNotes": "string",
      "mustNotChange": ["string"],
      "source": "user"
    }
  ],
  "places": [
    {
      "id": "string",
      "name": "string",
      "description": "string",
      "timeOfDay": "string",
      "weather": "string",
      "keyObjects": ["string"],
      "source": "user"
    }
  ],
  "chapters": [
    {
      "id": "string",
      "title": "string",
      "summary": "string",
      "beats": [
        {
          "text": "string",
          "characters": ["character id"],
          "place": "place id",
          "emotion": "string",
          "camera": "string",
          "motion": "string",
          "importance": "low | normal | hero",
          "source": "user"
        }
      ]
    }
  ],
  "rules": {
    "mustInclude": ["string"],
    "mustAvoid": ["string"],
    "sensitiveSubjects": ["string"]
  }
}
```

`importance: "hero"` marks a shot that can later use a paid animation clip. Other shots stay on the local camera move.

The Islamic parable path still refuses depiction of Prophets, Angels, or major Companions. A story file that puts those terms in a character or a beat is rejected and is not sent to an image or video API.

Download a filled example from **Story file** in the studio. The same button is the template.
