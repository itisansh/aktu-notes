export const labelField = { type: String, required: true, trim: true, minlength: 1, maxlength: 200 };

export const curriculumProperties = {
  branches: {
    type: [String],
    required: true,
    validate: {
      validator: values => values.length > 0 && values.length <= 20 && new Set(values).size === values.length && values.every(value => /^[A-Z0-9 &-]{1,40}$/.test(value)),
      message: 'Provide unique uppercase branches'
    }
  },
  semester: { type: Number, required: true, min: 1, max: 8, validate: Number.isInteger },
  syllabusVersion: labelField
};

export const modelOptions = { strict: 'throw', strictQuery: 'throw', versionKey: false, autoIndex: false, autoCreate: false, bufferCommands: false };
