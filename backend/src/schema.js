const stringField = { type: "string" };

export const ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["project", "scene_analysis", "face_replacement", "negative_prompt"],
  properties: {
    project: {
      type: "object",
      additionalProperties: false,
      required: ["title", "target", "aspect_ratio", "duration_seconds"],
      properties: {
        title: stringField,
        target: stringField,
        aspect_ratio: stringField,
        duration_seconds: { type: "number" },
      },
    },
    scene_analysis: {
      type: "object",
      additionalProperties: false,
      required: [
        "subject",
        "action",
        "setting",
        "camera_shot",
        "camera_movement",
        "lighting",
        "mood",
        "dialogue",
        "timeline",
      ],
      properties: {
        subject: stringField,
        action: stringField,
        setting: stringField,
        camera_shot: stringField,
        camera_movement: stringField,
        lighting: stringField,
        mood: stringField,
        dialogue: stringField,
        timeline: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["time", "event"],
            properties: {
              time: stringField,
              event: stringField,
            },
          },
        },
      },
    },
    face_replacement: {
      type: "object",
      additionalProperties: false,
      required: ["enabled", "reference", "subject", "instruction"],
      properties: {
        enabled: { type: "boolean" },
        reference: stringField,
        subject: stringField,
        instruction: stringField,
      },
    },
    negative_prompt: stringField,
  },
};

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value, keys) {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, i) => key === expected[i]);
}

function isString(value) {
  return typeof value === "string";
}

export function validateAnalysis(value) {
  if (!isObject(value) || !hasExactKeys(value, ANALYSIS_SCHEMA.required)) return false;

  const { project, scene_analysis: scene, face_replacement: face } = value;
  if (!isObject(project) || !hasExactKeys(project, ["title", "target", "aspect_ratio", "duration_seconds"])) return false;
  if (![project.title, project.target, project.aspect_ratio].every(isString)) return false;
  if (!Number.isFinite(project.duration_seconds) || project.duration_seconds < 0) return false;

  const sceneKeys = [
    "subject", "action", "setting", "camera_shot", "camera_movement",
    "lighting", "mood", "dialogue", "timeline",
  ];
  if (!isObject(scene) || !hasExactKeys(scene, sceneKeys)) return false;
  if (!sceneKeys.slice(0, -1).every((key) => isString(scene[key]))) return false;
  if (!Array.isArray(scene.timeline)) return false;
  if (!scene.timeline.every((item) =>
    isObject(item) &&
    hasExactKeys(item, ["time", "event"]) &&
    isString(item.time) &&
    isString(item.event)
  )) return false;

  if (!isObject(face) || !hasExactKeys(face, ["enabled", "reference", "subject", "instruction"])) return false;
  if (typeof face.enabled !== "boolean") return false;
  if (![face.reference, face.subject, face.instruction].every(isString)) return false;

  return isString(value.negative_prompt);
}
