export const labelSchema = { bsonType: 'string', minLength: 1, maxLength: 200 };

export const curriculumProperties = {
  branches: {
    bsonType: 'array',
    minItems: 1,
    uniqueItems: true,
    items: { bsonType: 'string', pattern: '^[A-Z0-9 &-]+$' }
  },
  semester: { bsonType: ['int', 'long', 'double'], minimum: 1, maximum: 8, multipleOf: 1 },
  syllabusVersion: labelSchema
};
