// Canonical AKTU B.Tech CSE 1st-4th year syllabus catalog (Semesters 1-8, 106 subjects).
export type SyllabusSubjectEntry = {
  code: string;
  name: string;
  semester: number;
  syllabusVersion: string;
  aliases?: readonly string[];
  units?: Readonly<Record<string, string>>;
  sharedSemesters?: readonly number[];
};

// Shared metadata for alternating Year 1 (Sem 1 & Sem 2) course pairs.
const Y1_PHYSICS_ALIASES = ['Physics', 'Quantum Physics', 'Engineering Physics'] as const;
const Y1_PHYSICS_UNITS = {
  '1': 'Fundamentals of Quantum Mechanics',
  '2': 'Quantum Theory of Solids',
  '3': 'Quantum Computing and Communication',
  '4': 'Photonics (Fiber Optics & Laser)',
  '5': 'Superconductors & Nano-materials'
} as const;

const Y1_CHEMISTRY_ALIASES = ['Chemistry', 'Applied Chemistry', 'Engineering Chemistry'] as const;
const Y1_CHEMISTRY_UNITS = {
  '1': 'Chemistry of Hardware Materials for Computing and Electronic Devices',
  '2': 'Energy Storage and Power Chemistry',
  '3': 'Sensors and Chemical Detection',
  '4': 'Nanomaterials and Functional Materials for Smart Systems',
  '5': 'Green Chemistry and E-waste Management'
} as const;

const Y1_ELECTRICAL_ALIASES = ['BEE', 'Electrical Engineering', 'Electrical'] as const;
const Y1_ELECTRICAL_UNITS = {
  '1': 'Basic Electrical Quantities and DC Circuits',
  '2': 'AC Circuits',
  '3': 'Three-Phase Systems',
  '4': 'Magnetic Circuits, Transformers',
  '5': 'Electrical Machines and Emerging Electrical Systems'
} as const;

const Y1_ELECTRONICS_ALIASES = ['Electronics Engineering', 'Electronics', 'ECE'] as const;
const Y1_ELECTRONICS_UNITS = {
  '1': 'Diodes and Power Supply Circuits',
  '2': 'Transistors as Switches and Amplifiers',
  '3': 'Operational Amplifier (Op-Amp)',
  '4': 'Digital Electronics Basics',
  '5': 'Electronic Systems and Emerging Applications'
} as const;

const Y1_IKS_ALIASES = ['IKS', 'Indian Knowledge System'] as const;
const Y1_IKS_UNITS = {
  '1': 'Foundations of the Indian Knowledge System',
  '2': 'Indian Mathematics, Astronomy and Scientific Thinking',
  '3': 'Engineering, Technology and Material Sciences',
  '4': 'Health, Wellness, Environment and Governance',
  '5': 'Contemporary Relevance, AI and Applications of IKS'
} as const;

const Y1_COMM_ALIASES = [
  'Professional Communication & Technical Writing',
  'Professional Communication',
  'Soft Skills'
] as const;
const Y1_COMM_UNITS = {
  '1': 'Professional Communication and Workplace Readiness',
  '2': 'Grammar and Vocabulary for Technical Writing',
  '3': 'Public Speaking, Presentation and AI-Assisted Communication',
  '4': 'Emotional Intelligence and Critical Thinking for Workplace Communication',
  '5': 'Leadership, Workplace Well-being, and Mindful Communication'
} as const;

const Y1_AI_ALIASES = [
  'Introduction to AI & Prompt Engineering',
  'AI and Prompt Engineering',
  'Prompt Engineering'
] as const;
const Y1_AI_UNITS = {
  '1': 'Introduction to Artificial Intelligence',
  '2': 'Core AI Concepts',
  '3': 'Generative AI and Large Language Models',
  '4': 'AI Applications Across Engineering Domains',
  '5': 'Prompt Engineering'
} as const;

const Y1_MECH_ALIASES = ['FME', 'Mechanical Engineering', 'Mechanical'] as const;
const Y1_MECH_UNITS = {
  '1': 'Engineering Mechanics and Strength of Materials (Basics)',
  '2': 'Thermodynamics and Heat Transfer Basics',
  '3': 'Machine Elements and Power Transmission',
  '4': 'Manufacturing Processes',
  '5': 'Mechatronics, Robotics, and Emerging Mechanical Systems'
} as const;

const Y1_CHEM_LAB_ALIASES = ['Applied Chemistry Lab', 'Chemistry Lab'] as const;
const Y1_ELEC_LAB_ALIASES = ['BEE Lab', 'Electrical Lab'] as const;
const Y1_EC_LAB_ALIASES = ['Electronics Lab'] as const;
const Y1_CAED_ALIASES = [
  'Computer-Aided Engineering Drawing Lab',
  'CAED',
  'CAED Lab',
  'Engineering Drawing'
] as const;
const Y1_IDT_ALIASES = [
  'Innovation & Design Thinking Lab (Project-Based Learning)',
  'Design Thinking Lab',
  'IDT'
] as const;
const Y1_LANG_LAB_ALIASES = ['English Lab'] as const;
const Y1_EVS_ALIASES = ['Environment and Sustainability', 'EVS', 'Environment'] as const;
const Y1_EVS_UNITS = {
  '1': 'Environment and Ecosystems',
  '2': 'Natural Resources and their Conservation',
  '3': 'Environmental Pollution',
  '4': 'Climate Change and Sustainable Development',
  '5': 'Environmental Protection, Law and the Role of Engineers'
} as const;
const Y1_GP_ALIASES = ['GP'] as const;

// Shared aliases for alternating Year 2 (Sem 3 & Sem 4) and Year 3 (Sem 5 & Sem 6) pairs.
const Y2_MATH4_ALIASES = ['Math IV', 'Maths 4', 'Maths-IV', 'Engineering Mathematics 4'] as const;
const Y2_UHV_ALIASES = ['Universal Human Values', 'UHV', 'UHVPE'] as const;
const Y2_TC_ALIASES = ['TC'] as const;
const Y2_CYBER_ALIASES = ['CS'] as const;
const Y2_PYTHON_ALIASES = ['Python'] as const;
const Y3_COI_ALIASES = ['COI'] as const;
const Y3_EITK_ALIASES = ['EITK', 'Indian Traditional Knowledge'] as const;

export const SYLLABUS_SUBJECTS: readonly SyllabusSubjectEntry[] = [
  // Semester 1 (2026-27)
  {
    code: 'AAS101E',
    name: 'Quantum Physics and Applications',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_PHYSICS_ALIASES,
    units: Y1_PHYSICS_UNITS
  },
  {
    code: 'AAS102D',
    name: 'Applied Chemistry for Smart Systems',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_CHEMISTRY_ALIASES,
    units: Y1_CHEMISTRY_UNITS
  },
  {
    code: 'AAS103D',
    name: 'Calculus and Linear Algebra',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: ['Maths 1', 'Mathematics 1', 'Engineering Mathematics 1'],
    units: {
      '1': 'Calculus',
      '2': 'Multiple Integrals',
      '3': 'Vector Calculus',
      '4': 'Matrices',
      '5': 'Introduction to Vector Space'
    }
  },
  {
    code: 'AEE101A',
    name: 'Fundamentals of Electrical Engineering',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_ELECTRICAL_ALIASES,
    units: Y1_ELECTRICAL_UNITS
  },
  {
    code: 'AEC101A',
    name: 'Fundamentals of Electronics Engineering',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_ELECTRONICS_ALIASES,
    units: Y1_ELECTRONICS_UNITS
  },
  {
    code: 'ACS101',
    name: 'Programming Languages',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: ['C and Python', 'PPS', 'Programming'],
    units: {
      '1': 'Programming Basics (C)',
      '2': 'Decision Making and Control Flow (C)',
      '3': 'Advanced Programming Concepts (C)',
      '4': 'Python Introduction',
      '5': 'Python Data Structures and Emerging Applications'
    }
  },
  {
    code: 'AAS104',
    name: 'Introduction to Indian Knowledge System',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_IKS_ALIASES,
    units: Y1_IKS_UNITS
  },
  {
    code: 'AAS105',
    name: 'Professional Communication and Technical Writing',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_COMM_ALIASES,
    units: Y1_COMM_UNITS
  },
  {
    code: 'AAI101',
    name: 'Introduction to AI and Prompt Engineering',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_AI_ALIASES,
    units: Y1_AI_UNITS
  },
  {
    code: 'AME101A',
    name: 'Fundamentals of Mechanical Engineering',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_MECH_ALIASES,
    units: Y1_MECH_UNITS
  },
  {
    code: 'AAS151',
    name: 'Applied Physics Lab',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: ['Physics Lab']
  },
  {
    code: 'AAS152D',
    name: 'Applied Chemistry for Smart Systems Lab',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_CHEM_LAB_ALIASES
  },
  {
    code: 'AEE151A',
    name: 'Electrical Engineering Lab',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_ELEC_LAB_ALIASES
  },
  {
    code: 'AEC151A',
    name: 'Electronics Engineering Lab',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_EC_LAB_ALIASES
  },
  {
    code: 'ACE151E',
    name: 'Computer Aided Engineering Drawing Lab',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_CAED_ALIASES
  },
  {
    code: 'AID151',
    name: 'Innovation & Design Thinking Lab',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_IDT_ALIASES
  },
  {
    code: 'AAS153',
    name: 'Language Lab',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_LANG_LAB_ALIASES
  },
  {
    code: 'AAC101',
    name: 'Environment & Sustainability',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_EVS_ALIASES,
    units: Y1_EVS_UNITS
  },
  {
    code: 'AGP151',
    name: 'General Proficiency',
    semester: 1,
    syllabusVersion: '2026-27',
    aliases: Y1_GP_ALIASES
  },

  // Semester 2 (2026-27)
  {
    code: 'AAS201E',
    name: 'Quantum Physics and Applications',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_PHYSICS_ALIASES,
    units: Y1_PHYSICS_UNITS
  },
  {
    code: 'AAS202D',
    name: 'Applied Chemistry for Smart Systems',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_CHEMISTRY_ALIASES,
    units: Y1_CHEMISTRY_UNITS
  },
  {
    code: 'AAS203D',
    name: 'Numerical Methods',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: ['Maths 2', 'Mathematics 2', 'Engineering Mathematics 2'],
    units: {
      '1': 'Differential Equations',
      '2': 'Complex Analysis',
      '3': 'Laplace Transform',
      '4': 'Fourier Series & Fourier Transform',
      '5': 'Applied Linear Algebra'
    }
  },
  {
    code: 'AEE201A',
    name: 'Fundamentals of Electrical Engineering',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_ELECTRICAL_ALIASES,
    units: Y1_ELECTRICAL_UNITS
  },
  {
    code: 'AEC201A',
    name: 'Fundamentals of Electronics Engineering',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_ELECTRONICS_ALIASES,
    units: Y1_ELECTRONICS_UNITS
  },
  {
    code: 'ACS201',
    name: 'Essentials of Data Structures',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: ['Essentials of Data Structure', 'Data Structures 1st Year'],
    units: {
      '1': 'Introduction and Arrays',
      '2': 'Linked List',
      '3': 'Stack and Queue',
      '4': 'Searching and Sorting',
      '5': 'Trees and Graphs (Concept Level)'
    }
  },
  {
    code: 'AAS204',
    name: 'Introduction to Indian Knowledge System',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_IKS_ALIASES,
    units: Y1_IKS_UNITS
  },
  {
    code: 'AAS205',
    name: 'Professional Communication and Technical Writing',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_COMM_ALIASES,
    units: Y1_COMM_UNITS
  },
  {
    code: 'AAI201',
    name: 'Introduction to AI and Prompt Engineering',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_AI_ALIASES,
    units: Y1_AI_UNITS
  },
  {
    code: 'AME201A',
    name: 'Fundamentals of Mechanical Engineering',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_MECH_ALIASES,
    units: Y1_MECH_UNITS
  },
  {
    code: 'AAS251',
    name: 'Applied Physics Lab',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: ['ASS251', 'Physics Lab']
  },
  {
    code: 'AAS252D',
    name: 'Applied Chemistry for Smart Systems Lab',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_CHEM_LAB_ALIASES
  },
  {
    code: 'AEE251A',
    name: 'Electrical Engineering Lab',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_ELEC_LAB_ALIASES
  },
  {
    code: 'AEC251A',
    name: 'Electronics Engineering Lab',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_EC_LAB_ALIASES
  },
  {
    code: 'ACE251E',
    name: 'Computer Aided Engineering Drawing Lab',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_CAED_ALIASES
  },
  {
    code: 'AID251',
    name: 'Innovation & Design Thinking Lab',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_IDT_ALIASES
  },
  {
    code: 'AAS253',
    name: 'Language Lab',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_LANG_LAB_ALIASES
  },
  {
    code: 'AAC201',
    name: 'Environment & Sustainability',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_EVS_ALIASES,
    units: Y1_EVS_UNITS
  },
  {
    code: 'AGP251',
    name: 'General Proficiency',
    semester: 2,
    syllabusVersion: '2026-27',
    aliases: Y1_GP_ALIASES
  },

  // Semester 3 (2023-24)
  {
    code: 'BAS303',
    name: 'Mathematics-IV',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: Y2_MATH4_ALIASES
  },
  {
    code: 'BVE301',
    name: 'Universal Human Value and Professional Ethics',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: Y2_UHV_ALIASES
  },
  {
    code: 'BAS301',
    name: 'Technical Communication',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: Y2_TC_ALIASES
  },
  {
    code: 'BCS301',
    name: 'Data Structure',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: ['Data Structures', 'DS', 'DSA'],
    units: {
      '1': 'Introduction, Arrays & Linked Lists',
      '2': 'Stacks & Queues',
      '3': 'Searching, Hashing & Sorting',
      '4': 'Trees (Binary Trees, BST, Threaded, AVL, B-Tree, Heaps)',
      '5': 'Graphs (Representations, Traversal, MST, Shortest Path)'
    }
  },
  {
    code: 'BCS302',
    name: 'Computer Organization and Architecture',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: ['COA'],
    units: {
      '1': 'Introduction, Bus Architecture & Processor Organization',
      '2': 'Arithmetic and Logic Unit',
      '3': 'Control Unit & Pipelining',
      '4': 'Memory (RAM, ROM, Cache & Virtual Memory)',
      '5': 'Input / Output & Serial Communication'
    }
  },
  {
    code: 'BCS303',
    name: 'Discrete Structures & Theory of Logic',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: ['Discrete Structures and Theory of Logic', 'DSTL', 'Discrete Mathematics'],
    units: {
      '1': 'Set Theory, Relations, POSET & Lattices',
      '2': 'Functions & Boolean Algebra',
      '3': 'Theory of Logics & Predicate Logic',
      '4': 'Algebraic Structures (Groups, Rings, Fields)',
      '5': 'Graphs & Combinatorics'
    }
  },
  {
    code: 'BCS351',
    name: 'Data Structure Lab',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: ['Data Structures Lab', 'DS Lab', 'DSA Lab']
  },
  {
    code: 'BCS352',
    name: 'Computer Organization and Architecture Lab',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: ['Computer Organization Lab', 'COA Lab']
  },
  {
    code: 'BCS353',
    name: 'Web Designing Workshop',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: ['WDW', 'Web Designing']
  },
  {
    code: 'BCC301',
    name: 'Cyber Security',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: Y2_CYBER_ALIASES
  },
  {
    code: 'BCC302',
    name: 'Python Programming',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: Y2_PYTHON_ALIASES
  },
  {
    code: 'BCC351',
    name: 'Internship Assessment / Mini Project',
    semester: 3,
    syllabusVersion: '2023-24',
    aliases: ['Mini Project', 'Internship Assessment']
  },

  // Semester 4 (2023-24)
  {
    code: 'BAS403',
    name: 'Mathematics-IV',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: Y2_MATH4_ALIASES
  },
  {
    code: 'BAS401',
    name: 'Technical Communication',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: Y2_TC_ALIASES
  },
  {
    code: 'BVE401',
    name: 'Universal Human Value and Professional Ethics',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: Y2_UHV_ALIASES
  },
  {
    code: 'BCS401',
    name: 'Operating System',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: ['Operating Systems', 'OS'],
    units: {
      '1': 'Introduction & OS Structure',
      '2': 'Concurrent Processes & Synchronization',
      '3': 'CPU Scheduling & Deadlock',
      '4': 'Memory Management',
      '5': 'I/O Management, Disk Scheduling & File System'
    }
  },
  {
    code: 'BCS402',
    name: 'Theory of Automata and Formal Languages',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: ['TAFL', 'Automata', 'TOC'],
    units: {
      '1': 'Basic Concepts and Automata Theory (DFA, NFA, Moore, Mealy)',
      '2': 'Regular Expressions and Languages',
      '3': 'Regular and Non-Regular Grammars (CFG, CNF, GNF)',
      '4': 'Push Down Automata and Properties of CFLs',
      '5': 'Turing Machines and Recursive Function Theory'
    }
  },
  {
    code: 'BCS403',
    name: 'Object Oriented Programming with Java',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: ['OOP with Java', 'OOPJ', 'Java'],
    units: {
      '1': 'Introduction, OOP Concepts & Packages',
      '2': 'Exception Handling, I/O Basics & Multithreading',
      '3': 'Java New Features (Lambdas, Streams, Records, Sealed Classes)',
      '4': 'Java Collections Framework',
      '5': 'Spring Framework & Spring Boot RESTful Web Services'
    }
  },
  {
    code: 'BCS451',
    name: 'Operating System Lab',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: ['OS Lab']
  },
  {
    code: 'BCS452',
    name: 'Object Oriented Programming with Java Lab',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: ['Java Lab', 'OOPJ Lab']
  },
  {
    code: 'BCS453',
    name: 'Cyber Security Workshop',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: ['CSW']
  },
  {
    code: 'BCC402',
    name: 'Python Programming',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: Y2_PYTHON_ALIASES
  },
  {
    code: 'BCC401',
    name: 'Cyber Security',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: Y2_CYBER_ALIASES
  },
  {
    code: 'BVE451',
    name: 'Sports and Yoga - II',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: ['Sports and Yoga']
  },
  {
    code: 'BVE452',
    name: 'NSS-II',
    semester: 4,
    syllabusVersion: '2023-24',
    aliases: ['NSS']
  },

  // Semester 5 (2024-25)
  {
    code: 'BCS501',
    name: 'Database Management Systems',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['Database Management System', 'DBMS'],
    units: {
      '1': 'Introduction & ER Modeling',
      '2': 'Relational Data Model, Language & SQL',
      '3': 'Database Design & Normalization',
      '4': 'Transaction Processing Concept & Distributed Database',
      '5': 'Concurrency Control Techniques'
    }
  },
  {
    code: 'BCS502',
    name: 'Web Technology',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['WT', 'Web Tech'],
    units: {
      '1': 'Introduction & Web Page Designing (HTML, XML)',
      '2': 'CSS & CSS Advanced',
      '3': 'Scripting (JavaScript, AJAX) & Networking',
      '4': 'Enterprise Java Bean, Node.js & Node.js with MongoDB',
      '5': 'Servlets & Java Server Pages (JSP)'
    }
  },
  {
    code: 'BCS503',
    name: 'Design and Analysis of Algorithms',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['Design and Analysis of Algorithm', 'DAA'],
    units: {
      '1': 'Introduction, Asymptotic Analysis & Sorting',
      '2': 'Advanced Data Structures (Red-Black Trees, B-Trees, Heaps, Tries, Skip List)',
      '3': 'Divide and Conquer & Greedy Methods',
      '4': 'Dynamic Programming, Backtracking & Branch and Bound',
      '5': 'Selected Topics (FFT, String Matching, NP-Completeness, Approximation & Randomized Algorithms)'
    }
  },
  {
    code: 'BCS051',
    name: 'Statistical Computing',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['SC'],
    units: {
      '1': 'Descriptive Statistics & Probability',
      '2': 'Inferential Statistics & Linear Methods for Regression Analysis',
      '3': 'Pseudo-Random Numbers, Monte Carlo Integration & McMC',
      '4': 'Resampling Methods, Density Estimation & Numerical Methods',
      '5': 'Introduction to R Programming & Statistical Analysis in R'
    }
  },
  {
    code: 'BCS052',
    name: 'Data Analytics',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['DA'],
    units: {
      '1': 'Introduction to Data Analytics & Lifecycle',
      '2': 'Data Analysis',
      '3': 'Mining Data Streams',
      '4': 'Frequent Itemsets and Clustering',
      '5': 'Frameworks, Visualization & Introduction to R'
    }
  },
  {
    code: 'BCS053',
    name: 'Computer Graphics',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['CG'],
    units: {
      '1': 'Introduction and Line/Circle Generation',
      '2': '2D Transformations, Windowing and Clipping',
      '3': 'Three Dimensional Graphics & 3D Clipping',
      '4': 'Curves and Surfaces (Spline, B-Spline, Bezier)',
      '5': 'Hidden Lines, Hidden Surfaces & Illumination Models'
    }
  },
  {
    code: 'BCS054',
    name: 'Object Oriented System Design with C++',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['OOSD', 'Object Oriented System Design'],
    units: {
      '1': 'Introduction to Object Orientation & UML',
      '2': 'Structural, Behavioural & Architectural Modeling',
      '3': 'Object Oriented Analysis, SA/SD, JSD & OOP Style',
      '4': 'C++ Basics & C++ Functions',
      '5': 'Objects, Classes, Inheritance & Polymorphism'
    }
  },
  {
    code: 'BCS055',
    name: 'Machine Learning Techniques',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['MLT'],
    units: {
      '1': 'Introduction & Types of Learning',
      '2': 'Regression, Bayesian Learning & Support Vector Machine',
      '3': 'Decision Tree Learning & Instance-Based Learning',
      '4': 'Artificial Neural Networks & Deep Learning',
      '5': 'Reinforcement Learning & Genetic Algorithms'
    }
  },
  {
    code: 'BCS056',
    name: 'Application of Soft Computing',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['ASC', 'Soft Computing'],
    units: {
      '1': 'Neural Networks-I (Introduction & Architecture)',
      '2': 'Neural Networks-II (Back Propagation Networks)',
      '3': 'Fuzzy Logic-I (Introduction)',
      '4': 'Fuzzy Logic-II (Fuzzy Membership, Rules)',
      '5': 'Genetic Algorithm (GA)'
    }
  },
  {
    code: 'BCS057',
    name: 'Image Processing',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['IP'],
    units: {
      '1': 'Digital Image Fundamentals',
      '2': 'Image Enhancement (Spatial & Frequency Domain)',
      '3': 'Image Restoration',
      '4': 'Image Segmentation',
      '5': 'Image Compression and Recognition'
    }
  },
  {
    code: 'BCS058',
    name: 'Data Warehousing and Data Mining',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['Data Warehousing & Data Mining', 'DWDM'],
    units: {
      '1': 'Data Warehousing',
      '2': 'Data Warehouse Process and Technology',
      '3': 'Data Mining & Pre-processing',
      '4': 'Classification, Clustering & Association Rules',
      '5': 'Data Visualization and Overall Perspective'
    }
  },
  {
    code: 'BCS551',
    name: 'Database Management Systems Lab',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['Database Management System Lab', 'DBMS Lab']
  },
  {
    code: 'BCS552',
    name: 'Web Technology Lab',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['WT Lab']
  },
  {
    code: 'BCS553',
    name: 'Design and Analysis of Algorithm Lab',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['Design and Analysis of Algorithms Lab', 'DAA Lab']
  },
  {
    code: 'BCS554',
    name: 'Mini Project or Internship Assessment',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['Mini Project', 'Internship Assessment']
  },
  {
    code: 'BNC501',
    name: 'Constitution of India',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: Y3_COI_ALIASES
  },
  {
    code: 'BNC502',
    name: 'Essence of Indian Traditional Knowledge',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: Y3_EITK_ALIASES
  },
  {
    code: 'BCAM051',
    name: 'Cloud Computing',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['CC']
  },
  {
    code: 'BCAI501',
    name: 'Artificial Intelligence',
    semester: 5,
    syllabusVersion: '2024-25',
    aliases: ['AI']
  },

  // Semester 6 (2024-25)
  {
    code: 'BCS601',
    name: 'Software Engineering',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['SE'],
    units: {
      '1': 'Introduction & SDLC Models',
      '2': 'Software Requirement Specifications (SRS) & SQA',
      '3': 'Software Design, Measurement and Metrics',
      '4': 'Software Testing',
      '5': 'Software Maintenance and Software Project Management'
    }
  },
  {
    code: 'BCS602',
    name: 'Compiler Design',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['CD'],
    units: {
      '1': 'Introduction to Compiler & Lexical/Syntax Specification',
      '2': 'Basic Parsing Techniques & LR Parsers',
      '3': 'Syntax-directed Translation',
      '4': 'Symbol Tables, Run-Time Administration & Error Recovery',
      '5': 'Code Generation & Code Optimization'
    }
  },
  {
    code: 'BCS603',
    name: 'Computer Networks',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['CN'],
    units: {
      '1': 'Introductory Concepts & Physical Layer',
      '2': 'Link Layer & Medium Access Control / LANs',
      '3': 'Network Layer',
      '4': 'Transport Layer',
      '5': 'Application Layer'
    }
  },
  {
    code: 'BCS061',
    name: 'Big Data',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['BD'],
    units: {
      '1': 'Introduction to Big Data',
      '2': 'Hadoop & Map Reduce',
      '3': 'HDFS & Hadoop Environment',
      '4': 'Hadoop Ecosystem, YARN, NoSQL, MongoDB, Spark & Scala',
      '5': 'Hadoop Ecosystem Frameworks (Pig, Hive, HBase, Zookeeper)'
    }
  },
  {
    code: 'BCS062',
    name: 'Augmented & Virtual Reality',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['Augmented and Virtual Reality', 'ARVR', 'AR & VR'],
    units: {
      '1': 'Virtual Reality, Virtual Environments & 3D Output Hardware',
      '2': '3D User Interface Input Hardware',
      '3': 'Software Technologies & VR Toolkits',
      '4': '3D Interaction Techniques, UI Design & VR Applications',
      '5': 'Augmented and Mixed Reality'
    }
  },
  {
    code: 'BCS063',
    name: 'Blockchain Architecture Design',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['Blockchain', 'BAD'],
    units: {
      '1': 'Introduction to Blockchain & Architecture/Design',
      '2': 'Consensus & Permissioned Blockchains',
      '3': 'Hyperledger Fabric',
      '4': 'Use Cases: Financial Software & Trade/Supply Chain',
      '5': 'Use Case: Government & Blockchain Cryptography/Security'
    }
  },
  {
    code: 'BCS064',
    name: 'Data Compression',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['DC'],
    units: {
      '1': 'Compression Techniques & Mathematical Preliminaries',
      '2': 'The Huffman Coding Algorithm',
      '3': 'Dictionary Techniques & Predictive Coding',
      '4': 'Distortion Criteria, Models & Scalar Quantization',
      '5': 'Vector Quantization & LBG Algorithm'
    }
  },
  {
    code: 'BOE067',
    name: 'Basics of Data Base Management System',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['Basics of Database Management System', 'Basics of DBMS'],
    units: {
      '1': 'Introduction & Data Modeling using ER Model',
      '2': 'Relational Database Concepts & Normalization',
      '3': 'Structured Query Language (SQL) & PL/SQL',
      '4': 'Transaction Processing & Concurrency Control',
      '5': 'Database Security & Recent Trends in DBMS'
    }
  },
  {
    code: 'BOE068',
    name: 'Software Project Management',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['SPM'],
    units: {
      '1': 'Project Evaluation and Project Planning',
      '2': 'Project Life Cycle and Effort Estimation',
      '3': 'Activity Planning and Risk Management',
      '4': 'Project Management and Control',
      '5': 'Staffing in Software Projects'
    }
  },
  {
    code: 'BCS651',
    name: 'Software Engineering Lab',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['SE Lab']
  },
  {
    code: 'BCS652',
    name: 'Compiler Design Lab',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['CD Lab']
  },
  {
    code: 'BCS653',
    name: 'Computer Networks Lab',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: ['CN Lab']
  },
  {
    code: 'BNC601',
    name: 'Constitution of India',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: Y3_COI_ALIASES
  },
  {
    code: 'BNC602',
    name: 'Essence of Indian Traditional Knowledge',
    semester: 6,
    syllabusVersion: '2024-25',
    aliases: Y3_EITK_ALIASES
  },

  // Semester 7 (2025-26)
  {
    code: 'BCS701',
    name: 'Artificial Intelligence',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['AI'],
    units: {
      '1': 'Introduction to Artificial Intelligence & Intelligent Agents',
      '2': 'Problem Solving & Search Strategies',
      '3': 'Knowledge Representation & Reasoning',
      '4': 'Uncertainty & Learning Techniques',
      '5': 'Applications of AI, Multi-Agent Systems & Explainable AI (XAI)'
    }
  },
  {
    code: 'BCS070',
    name: 'Internet of Things',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['IoT'],
    units: {
      '1': 'Internet of Things (IoT) & Design Principles for Connected Devices',
      '2': 'Hardware for IoT & Embedded Platforms',
      '3': 'Network & Communication Aspects in IoT',
      '4': 'Programming the Arduino',
      '5': 'Challenges in IoT Design & Applications'
    }
  },
  {
    code: 'BCS071',
    name: 'Cloud Computing',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['CC'],
    units: {
      '1': 'Introduction to Cloud Computing',
      '2': 'Cloud Enabling Technologies, SOA & Virtualization',
      '3': 'Cloud Architecture, Services (IaaS/PaaS/SaaS) and Storage',
      '4': 'Resource Management and Security in Cloud',
      '5': 'Cloud Technologies and Advancements (Hadoop, GAE, OpenStack, Federation)'
    }
  },
  {
    code: 'BCS072',
    name: 'Cryptography and Network Security',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['Cryptography & Network Security', 'CNS'],
    units: {
      '1': 'Security Attacks, Classical Ciphers & Modern Block Ciphers (DES, Triple DES)',
      '2': 'Number Theory, AES & Public Key Cryptosystems (RSA)',
      '3': 'Message Authentication Codes, Hash Functions (SHA) & Digital Signatures',
      '4': 'Key Management, Distribution (Diffie-Hellman, PKI) & Authentication (Kerberos, PGP, S/MIME)',
      '5': 'IP Security, SSL/SET & System Security (Intrusion, Firewalls)'
    }
  },
  {
    code: 'BCS073',
    name: 'Design & Development of Applications',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['Design and Development of Applications', 'DDA'],
    units: {
      '1': 'Introduction to Mobile Applications',
      '2': 'Basic Design & Mobile UI / Quality Constraints',
      '3': 'Advanced Design & Design Patterns for Mobile Applications',
      '4': 'Technology I – Android',
      '5': 'Technology II – iOS & Swift'
    }
  },
  {
    code: 'BCS751',
    name: 'Artificial Intelligence Lab',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['AI Lab']
  },
  {
    code: 'BCS752',
    name: 'Mini Project or Internship Assessment',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['Mini Project', 'Internship Assessment']
  },
  {
    code: 'BCS753',
    name: 'Project-I',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['Project 1']
  },
  {
    code: 'BCS754',
    name: 'Startup and Entrepreneurial Activity Assessment',
    semester: 7,
    syllabusVersion: '2025-26',
    aliases: ['Startup Activity', 'Entrepreneurial Activity']
  },

  // Semester 8 (2025-26)
  {
    code: 'BCS851',
    name: 'Project-II',
    semester: 8,
    syllabusVersion: '2025-26',
    aliases: ['Project 2']
  }
];

function normalizeCode(value: string): string {
  return value.trim().toUpperCase().replace(/[\s_-]+/g, '');
}

const byKey = new Map<string, SyllabusSubjectEntry>();
const bySemesterAndKey = new Map<string, SyllabusSubjectEntry>();

function indexKey(
  entry: SyllabusSubjectEntry,
  key: string
): void {
  if (!key) return;
  if (!byKey.has(key)) byKey.set(key, entry);
  const semKey = `${entry.semester}:${key}`;
  if (!bySemesterAndKey.has(semKey)) bySemesterAndKey.set(semKey, entry);
}

for (const entry of SYLLABUS_SUBJECTS) {
  indexKey(entry, normalizeCode(entry.code));
  indexKey(entry, entry.name.trim().toLowerCase());
  if (entry.aliases) {
    for (const alias of entry.aliases) {
      const trimmedAlias = alias.trim();
      if (!trimmedAlias) continue;
      indexKey(entry, trimmedAlias.toLowerCase());
      indexKey(entry, normalizeCode(trimmedAlias));
    }
  }
}

/**
 * Finds a canonical AKTU B.Tech CSE subject entry by code, name, or alias across all 4 years in O(1).
 */
export function findSyllabusSubject(
  query: string,
  semester?: number
): SyllabusSubjectEntry | undefined {
  const trimmed = String(query || '').trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  const normalized = normalizeCode(trimmed);

  if (typeof semester === 'number' && Number.isInteger(semester)) {
    const semMatch =
      bySemesterAndKey.get(`${semester}:${normalized}`) ||
      bySemesterAndKey.get(`${semester}:${lower}`);
    if (semMatch) return semMatch;
  }

  return byKey.get(normalized) || byKey.get(lower);
}

const CODE_TOKEN = '[A-Z]{2,4}[-\\s_]?\\d{3}[A-Z]?';
const PARENTHESIZED_CODE_RE = new RegExp(`\\((${CODE_TOKEN})\\)`, 'i');
const LEADING_CODE_RE = new RegExp(`^(${CODE_TOKEN})(?:$|[^A-Z0-9])`, 'i');

/**
 * Resolves a canonical subject name from a raw label/code, parenthesized code, or leading code.
 */
export function resolveCanonicalSubjectName(rawLabel: string, semester?: number): string {
  const trimmed = String(rawLabel || '').trim();
  if (!trimmed) return '';

  const direct = findSyllabusSubject(trimmed, semester);
  if (direct) return direct.name;

  const parenthesized = PARENTHESIZED_CODE_RE.exec(trimmed);
  if (parenthesized) {
    const byParens = findSyllabusSubject(parenthesized[1], semester);
    if (byParens) return byParens.name;
  }

  const leadingCode = LEADING_CODE_RE.exec(trimmed);
  if (leadingCode) {
    const byCode = findSyllabusSubject(leadingCode[1], semester);
    if (byCode) return byCode.name;
  }

  return trimmed;
}

const ELECTIVE_CODE_RE = /^(?:BCS|BCAM|KCS|BOE|KOE)0\d+$/i;
const ALL_ELECTIVE_SUBJECTS = SYLLABUS_SUBJECTS.filter((entry) => ELECTIVE_CODE_RE.test(entry.code));
const ALIAS_REGEX_CACHE = new Map<string, RegExp>();

/**
 * Returns AKTU departmental and open elective subjects, optionally filtered by year/semester.
 */
export function getElectiveSubjects(year?: string, semester?: number | null): SyllabusSubjectEntry[] {
  if (semester && Number.isInteger(semester)) {
    return ALL_ELECTIVE_SUBJECTS.filter((entry) => entry.semester === semester);
  }
  if (year === '3') return ALL_ELECTIVE_SUBJECTS.filter((entry) => entry.semester === 5 || entry.semester === 6);
  if (year === '4') return ALL_ELECTIVE_SUBJECTS.filter((entry) => entry.semester === 7 || entry.semester === 8);
  return ALL_ELECTIVE_SUBJECTS;
}

/**
 * Checks whether a material title matches any selected elective code, name, or alias.
 */
export function matchesSelectedElectives(
  title: string,
  electiveCodes: string[],
  semester?: number
): boolean {
  if (!electiveCodes.length) return false;
  const lowerTitle = String(title || '').toLowerCase();
  for (const code of electiveCodes) {
    const entry = findSyllabusSubject(code, semester) || findSyllabusSubject(code);
    if (!entry) continue;
    if (lowerTitle.includes(entry.code.toLowerCase())) return true;
    if (lowerTitle.includes(entry.name.toLowerCase())) return true;
    if (entry.aliases?.some((alias) => {
      const clean = alias.trim().toLowerCase();
      if (clean.length < 2) return false;
      let pattern = ALIAS_REGEX_CACHE.get(clean);
      if (!pattern) {
        pattern = new RegExp(`\\b${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        ALIAS_REGEX_CACHE.set(clean, pattern);
      }
      return pattern.test(lowerTitle);
    })) {
      return true;
    }
  }
  return false;
}
