#!/usr/bin/env python3
"""Parse GEDCOM 5.5.1 and generate family tree visualizations."""
import re
import sys
import subprocess
import os

def parse_gedcom(filepath):
    """Parse GEDCOM file into individuals and families."""
    individuals = {}
    families = {}
    
    with open(filepath, 'r', encoding='utf-8-sig') as f:
        lines = f.readlines()
    
    current_entity = None
    current_id = None
    current_tag = None
    
    for line in lines:
        line = line.strip()
        if not line:
            continue
        
        # Parse level, optional id, tag, optional value
        m = re.match(r'^(\d+)\s+(@\w+@)?\s*(\w+)\s*(.*)?$', line)
        if not m:
            continue
        
        level = int(m.group(1))
        xref = m.group(2)
        tag = m.group(3)
        value = (m.group(4) or '').strip()
        
        if level == 0:
            if tag == 'INDI' and xref:
                current_entity = 'INDI'
                current_id = xref
                individuals[xref] = {
                    'id': xref, 'name': '', 'given': '', 'surname': '',
                    'sex': '', 'birth_date': '', 'death_date': '',
                    'fams': [], 'famc': [], 'deceased': False
                }
            elif tag == 'FAM' and xref:
                current_entity = 'FAM'
                current_id = xref
                families[xref] = {
                    'id': xref, 'husb': None, 'wife': None, 
                    'children': [], 'marr_date': '', 'div': False
                }
            else:
                current_entity = None
                current_id = None
            current_tag = None
            continue
        
        if current_entity == 'INDI' and current_id:
            indi = individuals[current_id]
            if level == 1:
                current_tag = tag
                if tag == 'NAME':
                    indi['name'] = value.replace('/', '').strip()
                elif tag == 'SEX':
                    indi['sex'] = value
                elif tag == 'DEAT':
                    indi['deceased'] = True
                elif tag == 'FAMS':
                    indi['fams'].append(value)
                elif tag == 'FAMC':
                    indi['famc'].append(value)
            elif level == 2:
                if current_tag == 'NAME' and tag == 'GIVN':
                    indi['given'] = value
                elif current_tag == 'NAME' and tag == 'SURN':
                    indi['surname'] = value
                elif current_tag == 'BIRT' and tag == 'DATE':
                    indi['birth_date'] = value
                elif current_tag == 'DEAT' and tag == 'DATE':
                    indi['death_date'] = value
        
        elif current_entity == 'FAM' and current_id:
            fam = families[current_id]
            if level == 1:
                current_tag = tag
                if tag == 'HUSB':
                    fam['husb'] = value
                elif tag == 'WIFE':
                    fam['wife'] = value
                elif tag == 'CHIL':
                    fam['children'].append(value)
                elif tag == 'DIV':
                    fam['div'] = True
            elif level == 2:
                if current_tag == 'MARR' and tag == 'DATE':
                    fam['marr_date'] = value
    
    return individuals, families


def get_display_name(indi):
    """Get best display name for a person."""
    name = indi.get('given') or indi.get('name') or '?'
    if indi.get('surname'):
        name = f"{name} {indi['surname']}"
    return name.strip() or '?'


def get_ancestors(individuals, families, person_id, depth=0, max_depth=5):
    """Get ancestor IDs up to max_depth."""
    if depth >= max_depth or person_id not in individuals:
        return set()
    result = {person_id}
    for famc_id in individuals[person_id].get('famc', []):
        if famc_id in families:
            fam = families[famc_id]
            if fam['husb']:
                result |= get_ancestors(individuals, families, fam['husb'], depth+1, max_depth)
            if fam['wife']:
                result |= get_ancestors(individuals, families, fam['wife'], depth+1, max_depth)
    return result


def get_descendants(individuals, families, person_id, depth=0, max_depth=4):
    """Get descendant IDs up to max_depth."""
    if depth >= max_depth or person_id not in individuals:
        return set()
    result = {person_id}
    for fams_id in individuals[person_id].get('fams', []):
        if fams_id in families:
            fam = families[fams_id]
            # Include spouse
            if fam['husb'] and fam['husb'] != person_id:
                result.add(fam['husb'])
            if fam['wife'] and fam['wife'] != person_id:
                result.add(fam['wife'])
            for child_id in fam['children']:
                result |= get_descendants(individuals, families, child_id, depth+1, max_depth)
    return result


def escape_dot(s):
    """Escape string for Graphviz."""
    return s.replace('"', '\\"').replace('<', '\\<').replace('>', '\\>').replace('&', '&amp;')


def node_style(indi):
    """Get Graphviz node attributes based on person."""
    name = escape_dot(get_display_name(indi))
    dates = ''
    if indi.get('birth_date'):
        dates = indi['birth_date'][:4] if len(indi['birth_date']) >= 4 else indi['birth_date']
    if indi.get('death_date'):
        d = indi['death_date'][:4] if len(indi['death_date']) >= 4 else indi['death_date']
        dates += f' – {d}'
    elif indi.get('deceased'):
        dates += ' – ✝'
    
    label = name
    if dates:
        label += f'\\n{dates}'
    
    if indi['sex'] == 'M':
        color = '#4A90D9'
        fontcolor = 'white'
    elif indi['sex'] == 'F':
        color = '#E91E78'
        fontcolor = 'white'
    else:
        color = '#888888'
        fontcolor = 'white'
    
    style = 'filled,rounded'
    if indi.get('deceased'):
        style = 'filled,rounded,dashed'
    
    return f'label="{label}" style="{style}" fillcolor="{color}" fontcolor="{fontcolor}" fontname="Arial"'


def render_pedigree(individuals, families, root_id, outfile):
    """Render pedigree (ancestor) chart."""
    ancestor_ids = get_ancestors(individuals, families, root_id, max_depth=5)
    
    dot = ['digraph pedigree {']
    dot.append('  rankdir=RL;')
    dot.append('  node [shape=box fontsize=11 margin="0.15,0.08" penwidth=0.5];')
    dot.append('  edge [arrowhead=none color="#666666"];')
    dot.append(f'  label="Pedigree Chart — Ancestors of {escape_dot(get_display_name(individuals[root_id]))}";')
    dot.append('  labelloc=t; fontsize=16; fontname="Arial Bold";')
    dot.append('  bgcolor="#F8F9FA";')
    
    for pid in ancestor_ids:
        if pid in individuals:
            dot.append(f'  "{pid}" [{node_style(individuals[pid])}];')
    
    for fam_id, fam in families.items():
        for child_id in fam['children']:
            if child_id in ancestor_ids:
                if fam['husb'] and fam['husb'] in ancestor_ids:
                    dot.append(f'  "{child_id}" -> "{fam["husb"]}";')
                if fam['wife'] and fam['wife'] in ancestor_ids:
                    dot.append(f'  "{child_id}" -> "{fam["wife"]}";')
    
    dot.append('}')
    
    dotfile = outfile.replace('.png', '.dot')
    with open(dotfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(dot))
    
    subprocess.run(['dot', '-Tpng', '-Gdpi=150', dotfile, '-o', outfile], check=True)
    print(f"  Generated: {outfile} ({len(ancestor_ids)} people)")


def render_descendant(individuals, families, root_id, outfile):
    """Render descendant tree."""
    desc_ids = get_descendants(individuals, families, root_id, max_depth=3)
    
    dot = ['digraph descendants {']
    dot.append('  rankdir=TB;')
    dot.append('  node [shape=box fontsize=10 margin="0.12,0.06" penwidth=0.5];')
    dot.append('  edge [arrowhead=none color="#666666"];')
    dot.append(f'  label="Descendant Tree — {escape_dot(get_display_name(individuals[root_id]))}";')
    dot.append('  labelloc=t; fontsize=16; fontname="Arial Bold";')
    dot.append('  bgcolor="#F8F9FA";')
    
    for pid in desc_ids:
        if pid in individuals:
            dot.append(f'  "{pid}" [{node_style(individuals[pid])}];')
    
    # Marriage connectors
    rendered_fams = set()
    for fam_id, fam in families.items():
        if fam['husb'] in desc_ids and fam['wife'] in desc_ids:
            if fam['husb'] and fam['wife']:
                mid = f'marriage_{fam_id}'
                style = 'style=filled fillcolor="#FFD700" shape=diamond width=0.15 height=0.15 label=""'
                if fam['div']:
                    style = 'style=filled fillcolor="#FF4444" shape=diamond width=0.15 height=0.15 label=""'
                dot.append(f'  "{mid}" [{style}];')
                dot.append(f'  "{fam["husb"]}" -> "{mid}" [arrowhead=none];')
                dot.append(f'  "{fam["wife"]}" -> "{mid}" [arrowhead=none];')
                dot.append(f'  {{rank=same; "{fam["husb"]}"; "{mid}"; "{fam["wife"]}"}};')
                rendered_fams.add(fam_id)
                
                for child_id in fam['children']:
                    if child_id in desc_ids:
                        dot.append(f'  "{mid}" -> "{child_id}";')
        else:
            # Single parent visible
            parent_id = fam['husb'] if fam['husb'] in desc_ids else (fam['wife'] if fam['wife'] in desc_ids else None)
            if parent_id:
                for child_id in fam['children']:
                    if child_id in desc_ids:
                        dot.append(f'  "{parent_id}" -> "{child_id}";')
    
    dot.append('}')
    
    dotfile = outfile.replace('.png', '.dot')
    with open(dotfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(dot))
    
    subprocess.run(['dot', '-Tpng', '-Gdpi=150', dotfile, '-o', outfile], check=True)
    print(f"  Generated: {outfile} ({len(desc_ids)} people)")


def render_fan(individuals, families, root_id, outfile):
    """Render fan/radial chart using twopi layout."""
    ancestor_ids = get_ancestors(individuals, families, root_id, max_depth=5)
    
    dot = ['digraph fan {']
    dot.append(f'  root="{root_id}";')
    dot.append('  overlap=false;')
    dot.append('  node [shape=box fontsize=9 margin="0.1,0.05" penwidth=0.5];')
    dot.append('  edge [arrowhead=none color="#999999" penwidth=0.8];')
    dot.append(f'  label="Fan Chart — {escape_dot(get_display_name(individuals[root_id]))}";')
    dot.append('  labelloc=t; fontsize=16; fontname="Arial Bold";')
    dot.append('  bgcolor="#F8F9FA";')
    dot.append('  ranksep=1.5;')
    
    for pid in ancestor_ids:
        if pid in individuals:
            dot.append(f'  "{pid}" [{node_style(individuals[pid])}];')
    
    for fam_id, fam in families.items():
        for child_id in fam['children']:
            if child_id in ancestor_ids:
                if fam['husb'] and fam['husb'] in ancestor_ids:
                    dot.append(f'  "{child_id}" -> "{fam["husb"]}";')
                if fam['wife'] and fam['wife'] in ancestor_ids:
                    dot.append(f'  "{child_id}" -> "{fam["wife"]}";')
    
    dot.append('}')
    
    dotfile = outfile.replace('.png', '.dot')
    with open(dotfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(dot))
    
    subprocess.run(['twopi', '-Tpng', '-Gdpi=150', dotfile, '-o', outfile], check=True)
    print(f"  Generated: {outfile} ({len(ancestor_ids)} people)")


def render_allinone(individuals, families, outfile, max_people=80):
    """Render all-in-one tree (subset for readability)."""
    # Find the most connected individuals
    connection_count = {}
    for pid in individuals:
        indi = individuals[pid]
        count = len(indi.get('fams', [])) + len(indi.get('famc', []))
        connection_count[pid] = count
    
    # Start from the person with most connections and expand
    sorted_ids = sorted(connection_count, key=connection_count.get, reverse=True)
    selected = set()
    
    for pid in sorted_ids[:10]:  # start from top 10 most connected
        selected |= get_descendants(individuals, families, pid, max_depth=2)
        selected |= get_ancestors(individuals, families, pid, max_depth=2)
        if len(selected) >= max_people:
            break
    
    selected = set(list(selected)[:max_people])
    
    dot = ['digraph allinone {']
    dot.append('  rankdir=TB;')
    dot.append('  node [shape=box fontsize=8 margin="0.08,0.04" penwidth=0.5];')
    dot.append('  edge [arrowhead=none color="#999999" penwidth=0.6];')
    dot.append('  label="All-in-One Family View (subset)";')
    dot.append('  labelloc=t; fontsize=16; fontname="Arial Bold";')
    dot.append('  bgcolor="#F8F9FA";')
    dot.append('  splines=ortho;')
    
    for pid in selected:
        if pid in individuals:
            dot.append(f'  "{pid}" [{node_style(individuals[pid])}];')
    
    for fam_id, fam in families.items():
        husb_in = fam['husb'] in selected if fam['husb'] else False
        wife_in = fam['wife'] in selected if fam['wife'] else False
        
        if husb_in and wife_in:
            mid = f'm_{fam_id}'
            dot.append(f'  "{mid}" [shape=point width=0.08 height=0.08];')
            dot.append(f'  "{fam["husb"]}" -> "{mid}" [arrowhead=none];')
            dot.append(f'  "{fam["wife"]}" -> "{mid}" [arrowhead=none];')
            dot.append(f'  {{rank=same; "{fam["husb"]}"; "{mid}"; "{fam["wife"]}"}};')
            for child_id in fam['children']:
                if child_id in selected:
                    dot.append(f'  "{mid}" -> "{child_id}";')
        else:
            parent_id = fam['husb'] if husb_in else (fam['wife'] if wife_in else None)
            if parent_id:
                for child_id in fam['children']:
                    if child_id in selected:
                        dot.append(f'  "{parent_id}" -> "{child_id}";')
    
    dot.append('}')
    
    dotfile = outfile.replace('.png', '.dot')
    with open(dotfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(dot))
    
    subprocess.run(['dot', '-Tpng', '-Gdpi=150', dotfile, '-o', outfile], check=True)
    print(f"  Generated: {outfile} ({len(selected)} people)")


if __name__ == '__main__':
    gedfile = sys.argv[1] if len(sys.argv) > 1 else 'alrasheed.ged'
    outdir = sys.argv[2] if len(sys.argv) > 2 else '.'
    
    print(f"Parsing {gedfile}...")
    individuals, families = parse_gedcom(gedfile)
    print(f"  Found {len(individuals)} individuals, {len(families)} families")
    
    # Find a good root person (first person with both parents and children)
    root_id = None
    for pid, indi in individuals.items():
        if indi['famc'] and indi['fams']:
            root_id = pid
            break
    if not root_id:
        root_id = list(individuals.keys())[0]
    
    print(f"  Root person: {get_display_name(individuals[root_id])} ({root_id})")
    
    os.makedirs(outdir, exist_ok=True)
    
    print("\n1. Pedigree (Ancestor Chart)...")
    render_pedigree(individuals, families, root_id, os.path.join(outdir, 'pedigree.png'))
    
    print("\n2. Descendant Tree...")
    render_descendant(individuals, families, root_id, os.path.join(outdir, 'descendant.png'))
    
    print("\n3. Fan Chart (Radial)...")
    render_fan(individuals, families, root_id, os.path.join(outdir, 'fan.png'))
    
    print("\n4. All-in-One View...")
    render_allinone(individuals, families, os.path.join(outdir, 'allinone.png'))
    
    print("\nDone!")
