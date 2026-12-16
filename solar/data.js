// Content and bodies for the solar system version. Keep in step with the main site in src/components.
window.SOLAR = {
  person: {
    name: "Adrian Mysliwiec", role: "Software Engineer",
    intro: "I aim to build products that have a meaningful impact on people. Passionate about growing and adapting to new changes in life.",
    photo: "solar/headshot.jpg", location: "New York City, NY", email: "mysliwiec2003@gmail.com",
    links: [
      { label: "Resume", href: "https://mysliwiec.dev/resume.pdf" },
      { label: "GitHub", href: "https://github.com/MysliwiecAdrian" },
      { label: "LinkedIn", href: "https://www.linkedin.com/in/adrian-mysliwiec/" }
    ]
  },
  // look: texture recipe. size: radius in scene units (sun = 5). orbit: distance from sun.
  bodies: [
    { id: "about", label: "About", look: "sun", size: 5, orbit: 0, moons: [] },
    { id: "education", label: "Education", look: "rocky", size: 1.0, orbit: 11, moons: ["cs", "econ", "minor"] },
    { id: "skills", label: "Skills", look: "ocean", size: 1.5, orbit: 17, moons: [] },
    { id: "projects", label: "Projects", look: "desert", size: 1.25, orbit: 24.5, moons: ["unordinary", "campus", "ossim"] },
    { id: "experience", label: "Experience", look: "ringed", size: 2.7, orbit: 36, moons: ["accenture", "hunter", "unadat", "msk", "pharmaspectra"] },
    { id: "contact", label: "Contact", look: "ice", size: 1.7, orbit: 48, moons: [] }
  ],
  education: [
    { id: "cs", title: "Bachelor of Arts in Computer Science", place: "CUNY Hunter College", period: "2021 - 2025", text: "Focused on software engineering, algorithms, and data structures." },
    { id: "econ", title: "Bachelor of Arts in Economics", place: "CUNY Hunter College", period: "2021 - 2025", text: "Focused on global economics, public policy, and real-world mathematical applications." },
    { id: "minor", title: "Minor in Sociology", place: "CUNY Hunter College", period: "2021 - 2025", text: "" }
  ],
  educationNote: "Graduated Magna Cum Laude. Thomas Hunter Honors Program.",
  skills: [
    { title: "Frontend development", items: [["React/Next.js",85],["TypeScript",80],["HTML/CSS",95],["Tailwind CSS",79]] },
    { title: "Backend development", items: [["Node.js",88],["Python",82],["PostgreSQL",85],["SQL",80]] },
    { title: "Design & UX", items: [["Figma",84],["UI/UX Design",88],["Prototyping",80],["Miro",82]] },
    { title: "Object oriented programming", items: [["C++",93],["C",70],["Java",72],["PHP",75]] },
    { title: "Tools & others", items: [["Git",84],["Agile",92],["Jira/Linear",80],["Outsystems",78]] },
    { title: "AI & quality assurance", items: [["Defect Management",88],["qTest",85],["Test Reporting",85],["AI Tools (Claude)",82]] }
  ],
  projects: [
    { id: "unordinary", title: "Unordinary", sub: "AI powered calendar", text: "A web application designed to help busy individuals maintain their hobbies through intelligent, AI-driven scheduling.", tech: ["React","TypeScript","Node.js","PostgreSQL","GroqAI"], href: "https://github.com/KaziMansha/Unordinary" },
    { id: "campus", title: "Campus Management System", sub: "Enrollment web app", text: "User-centered web app that allows students/faculty to browse CUNY campuses and enroll/unenroll students into the database.", tech: ["React","Node.js","PostgreSQL","Express.js"], href: "https://github.com/HanzDG/project-client-side" },
    { id: "ossim", title: "Operating System Simulation", sub: "Systems programming", text: "Simulates core operating system behavior, including round-robin CPU scheduling, process creation and termination, disk I/O queues, and paged memory with LRU-based replacement.", tech: ["C++"], href: "https://github.com/MysliwiecAdrian/os-simulation" }
  ],
  experience: [
    { id: "accenture", title: "AI Native Software Engineering Analyst", place: "Accenture", where: "Manhattan, NY", period: "August 2026 - Present", text: "Support software testing and delivery for a large-scale, multi-country project.", points: ["Manage defect tracking in qTest, coordinating with the workstream lead and testers","Keep test reporting accurate and prepare status updates for leadership","Began developing an AI-based tool for tracking project scope"], tech: ["qTest","Claude","Software Testing","Defect Management"] },
    { id: "hunter", title: "Adjunct Lecturer", place: "CUNY Hunter College", where: "Manhattan, NY", period: "August 2025 - July 2026", text: "Educate multiple sections of Software Analysis & Design I (C++) in Object Oriented Principles.", points: ["Improve student work completion and grades by 40%","Collaborate with the lead professor and team of 20+ teaching assistants","Grade, proctor, and tutor students to support mastery of the course"], tech: ["C++","OOP","Software Analysis","Software Design"] },
    { id: "unadat", title: "Software Engineering Intern", place: "Unadat", where: "New York City, NY", period: "June 2025 - August 2025", text: "Built new features for the financial wellness SaaS platform to encompass multi-purpose usage.", points: ["Improve communications between testers and case managers by 15%","Achieved 100% completion of ticket goals over the course of multiple Agile sprints","Led a team of 10 members"], tech: ["PHP","HTML","CSS","JavaScript","SQL","Google Cloud"] },
    { id: "msk", title: "Software Developer Intern", place: "Memorial Sloan Kettering", where: "Manhattan, NY", period: "June 2024 - August 2024", text: "Built and maintained features that were core to patient experience during a transitional period to new technologies.", points: ["Implemented responsive features for Remote Monitoring","Improve doctor-patient communication efficiency for over 70,000+ patients","Collaborated in cross-function Agile teams utilizing version control for project deployment"], tech: ["React","JavaScript","SQL","Outsystems","Github","Agile"] },
    { id: "pharmaspectra", title: "Frontend Developer", place: "Pharmaspectra", where: "Manhattan, NY", period: "June 2021 - August 2021", text: "Established a new support portal for employees utilizing Zendesk Chatbot AI.", points: ["Provided a new centralized ticket system to assist 250+ employees","Integrated Zendesk API to boost automated support engagement by 35%","Reduced resolution time for tickets by 40%"], tech: ["HTML","CSS","JavaScript","Zendesk API","Github"] }
  ],
  // One line per body for the hover box, and short names for moon tabs and moon hover boxes.
  blurbs: {
    about: "Who I am and where I'm based",
    education: "Two degrees and a minor from CUNY Hunter College",
    skills: "24 skills across six areas",
    projects: "Three projects, with code on GitHub",
    experience: "Five roles, most recently at Accenture",
    contact: "Email, GitHub and LinkedIn"
  },
  short: {
    cs: "Computer Science", econ: "Economics", minor: "Sociology",
    unordinary: "Unordinary", campus: "Campus Management", ossim: "OS Simulation",
    accenture: "Accenture", hunter: "Hunter College", unadat: "Unadat", msk: "Sloan Kettering", pharmaspectra: "Pharmaspectra"
  },
  tint: { about: "#f6cf7e", education: "#b5a493", skills: "#6ba5d8", projects: "#dc8a5e", experience: "#e0c99f", contact: "#a9dde8" }
};
