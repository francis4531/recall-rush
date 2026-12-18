// "Put it in order" puzzles used in battles. Each: id (permanent), subject key, unit, title, steps in the correct order.
// Add new ones with new ids. 3 to 7 steps works best.
RR.sequences = [
  {id: "q-mitosis", s: "bio", u: 4, title: "Phases of mitosis", steps: ["Prophase", "Metaphase", "Anaphase", "Telophase"]},
  {id: "q-signal", s: "bio", u: 4, title: "Stages of cell signaling", steps: ["Reception", "Transduction", "Response"]},
  {id: "q-meiosis1", s: "bio", u: 5, title: "Meiosis I", steps: ["Prophase I: homologs pair and cross over", "Metaphase I: pairs line up at the middle", "Anaphase I: homologs separate", "Telophase I: two haploid cells form"]},
  {id: "q-resp", s: "bio", u: 3, title: "Aerobic cellular respiration", steps: ["Glycolysis", "Pyruvate oxidation", "Krebs (citric acid) cycle", "Electron transport chain and chemiosmosis"]},
  {id: "q-express", s: "bio", u: 6, title: "From gene to protein (eukaryotes)", steps: ["Transcription in the nucleus", "RNA processing (cap, tail, splicing)", "mRNA leaves the nucleus", "Translation at the ribosome"]},
  {id: "q-optimize", s: "calc", u: 3, title: "Solving an optimization problem", steps: ["Write the quantity to maximize or minimize", "Use the constraint to write it in one variable", "Differentiate and find critical points", "Justify it's a max or min and answer the question"]},
  {id: "q-separate", s: "calc", u: 6, title: "Solving a separable differential equation", steps: ["Separate: y terms with dy, x terms with dx", "Integrate both sides", "Add + C", "Use the initial condition to find C", "Solve for y"]},
  {id: "q-fbd", s: "phys", u: 2, title: "Solving a Newton's second law problem", steps: ["Draw a free-body diagram", "Choose axes", "Write ΣF = ma for each axis", "Solve for the unknown"]},
  {id: "q-entry", s: "econ", u: 5, title: "Long-run adjustment in perfect competition", steps: ["Firms earn positive economic profit", "New firms enter the market", "Market supply increases", "Price falls", "Economic profit returns to zero"]},
  {id: "q-bill", s: "gov", u: 2, title: "How a bill becomes law", steps: ["Introduced in the House or Senate", "Committee review and markup", "Floor debate and vote", "Other chamber passes the same bill", "President signs it (or Congress overrides a veto)"]},
  {id: "q-amend", s: "gov", u: 1, title: "Amending the Constitution (usual route)", steps: ["Proposed by 2/3 of both houses of Congress", "Sent to the states", "Ratified by 3/4 of the states", "Becomes part of the Constitution"]},
  {id: "q-osi", s: "cyber", u: 3, title: "OSI layers, bottom to top", steps: ["Physical", "Data Link", "Network", "Transport", "Session", "Presentation", "Application"]},
  {id: "q-tcp", s: "cyber", u: 3, title: "TCP three-way handshake", steps: ["SYN", "SYN-ACK", "ACK"]},
  {id: "q-ir", s: "cyber", u: 5, title: "Incident response (NIST)", steps: ["Preparation", "Detection and analysis", "Containment", "Eradication", "Recovery", "Lessons learned"]},
  {id: "q-lear", s: "lit", u: 3, title: "King Lear: order of events", steps: ["Lear divides his kingdom by declarations of love", "Cordelia is disinherited", "Goneril and Regan turn Lear away", "Lear rages in the storm", "Gloucester is blinded", "Cordelia is killed", "Lear dies"]},
  {id: "q-namesake", s: "lit", u: 1, title: "The Namesake: order of events", steps: ["Ashoke survives a train crash", "Gogol is born and named", "Gogol renames himself Nikhil", "Ashoke dies", "Gogol marries Moushumi", "Gogol begins reading his namesake's stories"]}
];
