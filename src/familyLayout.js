/**
 * Family Tree Layout Engine v8 — Focused View
 * 
 * Instead of rendering all 883 people at once (which creates a 63:1 aspect ratio),
 * this engine renders a focused subset:
 * - Start from a root person
 * - Show their ancestors (2 gens up)
 * - Show their descendants (3 gens down)
 * - Expandable on demand
 * 
 * Layout rules:
 * - Couples side by side (horizontal connector)
 * - Children centered below parents (T-junction)
 * - Orthogonal connectors only
 * - Each generation on its own Y level
 */

const NODE_W = 100;
const NODE_H = 100;
const COUPLE_GAP = 25;
const SIBLING_GAP = 40;
const GEN_GAP = 200;

export function buildFamilyLayout(familyData, rootId = null, maxGenDown = 4, maxGenUp = 2) {
  const byId = new Map();
  familyData.forEach(p => byId.set(p.id, p));

  // Build child lookup
  const personChildren = new Map();
  familyData.forEach(p => {
    if (p.fid) {
      if (!personChildren.has(p.fid)) personChildren.set(p.fid, []);
      if (!personChildren.get(p.fid).includes(p.id)) personChildren.get(p.fid).push(p.id);
    }
    if (p.mid) {
      if (!personChildren.has(p.mid)) personChildren.set(p.mid, []);
      if (!personChildren.get(p.mid).includes(p.id)) personChildren.get(p.mid).push(p.id);
    }
  });

  // Find root if not specified
  if (!rootId) {
    const hasParent = new Set();
    familyData.forEach(p => { if (p.fid || p.mid) hasParent.add(p.id); });
    
    function countDesc(id, visited = new Set()) {
      if (visited.has(id)) return 0;
      visited.add(id);
      let count = 0;
      (personChildren.get(id) || []).forEach(c => { count += 1 + countDesc(c, visited); });
      const p = byId.get(id);
      if (p && p.pids) {
        p.pids.forEach(pid => {
          (personChildren.get(pid) || []).forEach(c => {
            if (!visited.has(c)) { count += 1 + countDesc(c, visited); }
          });
        });
      }
      return count;
    }

    const roots = familyData
      .filter(p => !hasParent.has(p.id))
      .map(p => ({ id: p.id, desc: countDesc(p.id) }))
      .sort((a, b) => b.desc - a.desc);
    
    rootId = roots[0]?.id || familyData[0]?.id;
  }

  // Collect visible people: root + ancestors (up) + descendants (down)
  const visible = new Set();
  
  // Add ancestors
  function addAncestors(id, depth) {
    if (depth > maxGenUp || !id) return;
    visible.add(id);
    const p = byId.get(id);
    if (!p) return;
    if (p.fid) { visible.add(p.fid); addAncestors(p.fid, depth + 1); }
    if (p.mid) { visible.add(p.mid); addAncestors(p.mid, depth + 1); }
  }

  // Add descendants
  function addDescendants(id, depth) {
    if (depth > maxGenDown || !id) return;
    visible.add(id);
    const p = byId.get(id);
    if (!p) return;
    // Add spouse
    if (p.pids) p.pids.forEach(pid => visible.add(pid));
    // Add children
    const children = getUniqueChildren(id);
    children.forEach(cid => addDescendants(cid, depth + 1));
  }

  function getUniqueChildren(personId) {
    const result = new Set();
    (personChildren.get(personId) || []).forEach(c => result.add(c));
    // Also get children through spouse
    const p = byId.get(personId);
    if (p && p.pids) {
      p.pids.forEach(pid => {
        (personChildren.get(pid) || []).forEach(c => result.add(c));
      });
    }
    return [...result];
  }

  addAncestors(rootId, 0);
  addDescendants(rootId, 0);

  // Now layout only visible people
  const positions = new Map();
  const laid = new Set();

  // Measure subtree width (recursive)
  function measure(personId, depth) {
    if (laid.has(personId) || depth > maxGenDown) return NODE_W;
    if (!visible.has(personId)) return NODE_W;
    
    const person = byId.get(personId);
    if (!person) return NODE_W;

    const partner = (person.pids || []).find(pid => visible.has(pid) && !laid.has(pid));
    const unitWidth = partner ? (NODE_W * 2 + COUPLE_GAP) : NODE_W;

    const children = getUniqueChildren(personId).filter(c => visible.has(c) && !laid.has(c));
    if (children.length === 0) return unitWidth;

    let childrenWidth = 0;
    children.forEach((cid, i) => {
      childrenWidth += measure(cid, depth + 1);
      if (i < children.length - 1) childrenWidth += SIBLING_GAP;
    });

    return Math.max(unitWidth, childrenWidth);
  }

  // Layout subtree
  function layout(personId, centerX, y, depth) {
    if (laid.has(personId) || depth > maxGenDown) return;
    if (!visible.has(personId)) return;
    
    const person = byId.get(personId);
    if (!person) return;

    laid.add(personId);

    // Find partner
    const partner = (person.pids || []).find(pid => visible.has(pid) && !laid.has(pid));
    
    if (partner) {
      laid.add(partner);
      // Place couple side by side
      const pData = byId.get(personId);
      const sData = byId.get(partner);
      
      // Female left, male right (for visual convention)
      let leftId = personId, rightId = partner;
      if (pData.gender === 'male') {
        rightId = personId;
        leftId = partner;
      }
      
      positions.set(leftId, { x: centerX - NODE_W / 2 - COUPLE_GAP / 2, y });
      positions.set(rightId, { x: centerX + NODE_W / 2 + COUPLE_GAP / 2, y });
    } else {
      positions.set(personId, { x: centerX, y });
    }

    // Layout children
    const children = getUniqueChildren(personId).filter(c => visible.has(c) && !laid.has(c));
    if (children.length === 0) return;

    // Measure children
    const childMeasures = children.map(cid => ({
      id: cid,
      width: measure(cid, depth + 1),
    }));

    const totalWidth = childMeasures.reduce((s, c) => s + c.width, 0)
      + (childMeasures.length - 1) * SIBLING_GAP;

    const childY = y + GEN_GAP;
    let x = centerX - totalWidth / 2;

    childMeasures.forEach(({ id: cid, width }) => {
      layout(cid, x + width / 2, childY, depth + 1);
      x += width + SIBLING_GAP;
    });
  }

  // Layout ancestors above the root
  function layoutAncestors(personId, centerX, y, depth) {
    if (depth > maxGenUp) return;
    const person = byId.get(personId);
    if (!person) return;

    if (person.fid && visible.has(person.fid) && !positions.has(person.fid)) {
      const father = byId.get(person.fid);
      const mother = person.mid && visible.has(person.mid) ? byId.get(person.mid) : null;
      
      const parentY = y - GEN_GAP;
      
      if (mother && !positions.has(person.mid)) {
        positions.set(person.fid, { x: centerX + NODE_W / 2 + COUPLE_GAP / 2, y: parentY });
        positions.set(person.mid, { x: centerX - NODE_W / 2 - COUPLE_GAP / 2, y: parentY });
        layoutAncestors(person.fid, centerX + NODE_W / 2 + COUPLE_GAP / 2 + NODE_W, parentY, depth + 1);
        layoutAncestors(person.mid, centerX - NODE_W / 2 - COUPLE_GAP / 2 - NODE_W, parentY, depth + 1);
      } else {
        positions.set(person.fid, { x: centerX, y: parentY });
        layoutAncestors(person.fid, centerX, parentY, depth + 1);
      }
    } else if (person.mid && visible.has(person.mid) && !positions.has(person.mid)) {
      const parentY = y - GEN_GAP;
      positions.set(person.mid, { x: centerX, y: parentY });
      layoutAncestors(person.mid, centerX, parentY, depth + 1);
    }
  }

  // Start layout from root
  const rootWidth = measure(rootId, 0);
  const rootCenterX = rootWidth / 2;
  const rootY = maxGenUp * GEN_GAP; // Leave space for ancestors above

  layout(rootId, rootCenterX, rootY, 0);
  layoutAncestors(rootId, rootCenterX, rootY, 0);

  // === Build React Flow output ===
  const nodes = [];
  const edges = [];
  let edgeId = 0;

  for (const [id, pos] of positions) {
    const person = byId.get(id);
    if (!person) continue;
    
    nodes.push({
      id: String(id),
      type: 'person',
      position: { x: pos.x - NODE_W / 2, y: pos.y },
      data: {
        name: person.name,
        gender: person.gender,
        dates: person.dates,
        hasChildren: (personChildren.get(id) || []).some(c => !visible.has(c)),
      },
    });
  }

  // Partner edges
  const addedPartners = new Set();
  for (const [id] of positions) {
    const person = byId.get(id);
    if (!person || !person.pids) continue;
    person.pids.forEach(pid => {
      const key = [Math.min(id, pid), Math.max(id, pid)].join('-');
      if (!addedPartners.has(key) && positions.has(pid)) {
        addedPartners.add(key);
        edges.push({
          id: `p-${edgeId++}`,
          source: String(id),
          target: String(pid),
          sourceHandle: 'partner-left',
          targetHandle: 'partner-right',
          type: 'straight',
          style: { stroke: '#D4AF37', strokeWidth: 2 },
        });
      }
    });
  }

  // Parent-child edges
  for (const [id] of positions) {
    const person = byId.get(id);
    if (!person) continue;
    const parentId = person.fid && positions.has(person.fid) ? person.fid : 
                     person.mid && positions.has(person.mid) ? person.mid : null;
    if (parentId) {
      edges.push({
        id: `c-${edgeId++}`,
        source: String(parentId),
        target: String(id),
        type: 'smoothstep',
        style: { stroke: '#6B7280', strokeWidth: 1.5 },
      });
    }
  }

  return { nodes, edges, visibleCount: positions.size, totalCount: familyData.length };
}
