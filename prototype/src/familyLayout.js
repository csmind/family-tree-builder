/**
 * Family Tree Layout Engine v6 — Simple & Correct
 * 
 * Two-pass approach:
 * Pass 1: BFS from root to assign generation (y-level)
 * Pass 2: Within each generation, order and space nodes
 * 
 * Key rule: married-in spouses get their partner's generation
 */

const NODE_W = 100;
const NODE_H = 100;
const H_SPACING = 20;    // tight horizontal between nodes
const V_SPACING = 250;   // generous vertical between generations

export function buildFamilyLayout(familyData) {
  const byId = new Map();
  familyData.forEach(p => byId.set(p.id, p));

  // === PASS 1: Assign generations via BFS ===
  const generation = new Map();
  const hasParentInData = new Set();
  familyData.forEach(p => { if (p.fid || p.mid) hasParentInData.add(p.id); });

  // Build parent->children index
  const childrenOfPerson = new Map();
  familyData.forEach(p => {
    if (p.fid) {
      if (!childrenOfPerson.has(p.fid)) childrenOfPerson.set(p.fid, []);
      childrenOfPerson.get(p.fid).push(p.id);
    }
    if (p.mid) {
      if (!childrenOfPerson.has(p.mid)) childrenOfPerson.set(p.mid, []);
      childrenOfPerson.get(p.mid).push(p.id);
    }
  });

  // Find THE root: person with most descendants and no parents
  function countAllDesc(id, visited = new Set()) {
    if (visited.has(id)) return 0;
    visited.add(id);
    let count = 0;
    (childrenOfPerson.get(id) || []).forEach(c => {
      count += 1 + countAllDesc(c, visited);
    });
    const p = byId.get(id);
    if (p && p.pids) {
      p.pids.forEach(pid => {
        (childrenOfPerson.get(pid) || []).forEach(c => {
          if (!visited.has(c)) count += 1 + countAllDesc(c, visited);
        });
      });
    }
    return count;
  }

  const roots = familyData
    .filter(p => !hasParentInData.has(p.id))
    .map(p => ({ id: p.id, desc: countAllDesc(p.id) }))
    .sort((a, b) => b.desc - a.desc);

  // BFS from root
  const bfsQueue = [];
  if (roots.length > 0) {
    bfsQueue.push({ id: roots[0].id, gen: 0 });
  }

  while (bfsQueue.length > 0) {
    const { id, gen } = bfsQueue.shift();
    if (generation.has(id)) continue;
    generation.set(id, gen);

    const person = byId.get(id);
    if (!person) continue;

    // Spouse gets same generation
    if (person.pids) {
      person.pids.forEach(pid => {
        if (!generation.has(pid)) {
          generation.set(pid, gen);
          bfsQueue.push({ id: pid, gen });
        }
      });
    }

    // Children get gen + 1
    (childrenOfPerson.get(id) || []).forEach(cid => {
      if (!generation.has(cid)) {
        bfsQueue.push({ id: cid, gen: gen + 1 });
      }
    });
  }

  // Assign remaining unvisited people
  familyData.forEach(p => {
    if (!generation.has(p.id)) {
      // Try partner's generation
      if (p.pids) {
        for (const pid of p.pids) {
          if (generation.has(pid)) {
            generation.set(p.id, generation.get(pid));
            break;
          }
        }
      }
      if (!generation.has(p.id)) {
        generation.set(p.id, 0);
      }
    }
  });

  // === PASS 2: Position nodes ===
  // Group by generation
  const genGroups = new Map();
  for (const [id, gen] of generation) {
    if (!genGroups.has(gen)) genGroups.set(gen, []);
    genGroups.get(gen).push(id);
  }

  // Within each generation, order: keep couples adjacent
  const positions = new Map();
  const sortedGens = [...genGroups.keys()].sort((a, b) => a - b);

  sortedGens.forEach(gen => {
    let members = genGroups.get(gen);

    // Sort members: group couples together
    const ordered = [];
    const placed = new Set();

    members.forEach(id => {
      if (placed.has(id)) return;
      const person = byId.get(id);
      
      // Check for partner in same generation
      if (person && person.pids) {
        const partner = person.pids.find(pid => 
          generation.get(pid) === gen && !placed.has(pid)
        );
        if (partner) {
          placed.add(id);
          placed.add(partner);
          // Female left, Male right (for RTL display)
          const p1 = byId.get(id);
          const p2 = byId.get(partner);
          if (p1.gender === 'female') {
            ordered.push({ type: 'couple', ids: [id, partner] });
          } else {
            ordered.push({ type: 'couple', ids: [partner, id] });
          }
          return;
        }
      }
      placed.add(id);
      ordered.push({ type: 'single', ids: [id] });
    });

    // Position within row
    const y = gen * V_SPACING;
    let x = 0;
    const COUPLE_INTERNAL_GAP = 20;

    ordered.forEach(item => {
      if (item.type === 'couple') {
        positions.set(item.ids[0], { x, y });
        positions.set(item.ids[1], { x: x + NODE_W + COUPLE_INTERNAL_GAP, y });
        x += NODE_W * 2 + COUPLE_INTERNAL_GAP + H_SPACING;
      } else {
        positions.set(item.ids[0], { x, y });
        x += NODE_W + H_SPACING;
      }
    });

    // Center the row
    const rowWidth = x - H_SPACING;
    const offset = -rowWidth / 2;
    ordered.forEach(item => {
      item.ids.forEach(id => {
        if (positions.has(id)) {
          positions.get(id).x += offset;
        }
      });
    });
  });

  // === PASS 3: Improve child-parent alignment ===
  // For each couple, move them to be centered above their children
  // Do this from bottom generation up
  for (let pass = 0; pass < 3; pass++) {
    [...sortedGens].reverse().forEach(gen => {
      if (gen === sortedGens[sortedGens.length - 1]) return; // skip bottom

      const members = genGroups.get(gen);
      const placed = new Set();

      members.forEach(id => {
        if (placed.has(id)) return;
        const person = byId.get(id);
        
        // Find all children of this person
        const myChildren = (childrenOfPerson.get(id) || []).filter(c => positions.has(c));
        
        // If couple, merge children
        let partnerId = null;
        if (person && person.pids) {
          partnerId = person.pids.find(pid => generation.get(pid) === gen && !placed.has(pid));
        }

        let allChildren = [...myChildren];
        if (partnerId) {
          const partnerChildren = (childrenOfPerson.get(partnerId) || []).filter(c => positions.has(c));
          partnerChildren.forEach(c => { if (!allChildren.includes(c)) allChildren.push(c); });
        }

        if (allChildren.length === 0) return;

        // Find center of children
        const childXs = allChildren.map(c => positions.get(c).x + NODE_W / 2);
        const childCenter = (Math.min(...childXs) + Math.max(...childXs)) / 2;

        // Move parent(s) to center above children
        if (partnerId) {
          placed.add(id);
          placed.add(partnerId);
          const coupleWidth = NODE_W * 2 + 20; // node + gap + node
          positions.get(id).x = childCenter - coupleWidth / 2;
          positions.get(partnerId).x = childCenter + coupleWidth / 2 - NODE_W;
        } else {
          placed.add(id);
          positions.get(id).x = childCenter - NODE_W / 2;
        }
      });
    });
  }

  // === Build React Flow output ===
  const nodes = familyData
    .filter(p => positions.has(p.id))
    .map(person => ({
      id: String(person.id),
      type: 'person',
      position: positions.get(person.id),
      data: {
        name: person.name,
        gender: person.gender,
        dates: person.dates,
      },
    }));

  const edges = [];
  let edgeId = 0;

  // Partner edges (gold)
  const addedPartners = new Set();
  familyData.forEach(person => {
    if (person.pids) {
      person.pids.forEach(pid => {
        const key = [Math.min(person.id, pid), Math.max(person.id, pid)].join('-');
        if (!addedPartners.has(key) && positions.has(person.id) && positions.has(pid)) {
          addedPartners.add(key);
          edges.push({
            id: `p-${edgeId++}`,
            source: String(person.id),
            target: String(pid),
            sourceHandle: 'partner-left',
            targetHandle: 'partner-right',
            type: 'straight',
            style: { stroke: '#D4AF37', strokeWidth: 2 },
          });
        }
      });
    }
  });

  // Parent→child edges (one parent per child to avoid double lines)
  familyData.forEach(person => {
    const parentId = person.fid || person.mid;
    if (parentId && positions.has(parentId) && positions.has(person.id)) {
      edges.push({
        id: `c-${edgeId++}`,
        source: String(parentId),
        target: String(person.id),
        type: 'smoothstep',
        style: { stroke: '#6B7280', strokeWidth: 1.5 },
      });
    }
  });

  return { nodes, edges };
}
