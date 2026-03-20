#!/usr/bin/env python3
"""Render family tree following proper genealogy conventions:
- T-junction connectors (vertical drop → horizontal bar → vertical drops)
- Orthogonal lines only (90° angles, no arrows, no curves)
- Spouses side by side with horizontal connector
- Top-down generational flow
- Ovals with silhouette placeholder, name below
"""
import re
import sys
import os

def parse_gedcom(filepath):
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
                    'sex': '', 'birth_year': '', 'death_year': '',
                    'fams': [], 'famc': [], 'deceased': False
                }
            elif tag == 'FAM' and xref:
                current_entity = 'FAM'
                current_id = xref
                families[xref] = {
                    'id': xref, 'husb': None, 'wife': None,
                    'children': [], 'div': False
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
                    # Extract year
                    ym = re.search(r'(\d{4})', value)
                    if ym:
                        indi['birth_year'] = ym.group(1)
                elif current_tag == 'DEAT' and tag == 'DATE':
                    ym = re.search(r'(\d{4})', value)
                    if ym:
                        indi['death_year'] = ym.group(1)
        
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
    
    return individuals, families


def get_display_name(indi):
    name = indi.get('given') or indi.get('name') or '?'
    if indi.get('surname'):
        name = f"{name} {indi['surname']}"
    return name.strip() or '?'


def get_dates(indi):
    parts = []
    if indi.get('birth_year'):
        parts.append(indi['birth_year'])
    if indi.get('death_year'):
        parts.append(indi['death_year'])
    elif indi.get('deceased'):
        if parts:
            parts.append('✝')
    if len(parts) == 2:
        return f"{parts[0]} – {parts[1]}"
    elif len(parts) == 1:
        return parts[0]
    return ''


def get_descendants(individuals, families, person_id, depth=0, max_depth=3):
    if depth >= max_depth or person_id not in individuals:
        return set()
    result = {person_id}
    for fams_id in individuals[person_id].get('fams', []):
        if fams_id in families:
            fam = families[fams_id]
            if fam['husb'] and fam['husb'] != person_id:
                result.add(fam['husb'])
            if fam['wife'] and fam['wife'] != person_id:
                result.add(fam['wife'])
            for child_id in fam['children']:
                result |= get_descendants(individuals, families, child_id, depth+1, max_depth)
    return result


def get_ancestors(individuals, families, person_id, depth=0, max_depth=5):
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


def esc(s):
    return s.replace('"', '\\"').replace('\\', '\\\\')


def render_descendant_tree(individuals, families, root_id, outfile, max_depth=3):
    """Proper descendant tree with T-junction connectors."""
    desc_ids = get_descendants(individuals, families, root_id, max_depth=max_depth)
    
    dot = []
    dot.append('digraph family {')
    dot.append('  // Global settings')
    dot.append('  rankdir=TB;')
    dot.append('  splines=ortho;')
    dot.append('  nodesep=0.6;')
    dot.append('  ranksep=1.2;')
    dot.append('  bgcolor="#FDF8F0";')  # Warm beige
    dot.append('  pad="0.5";')
    dot.append('  ')
    dot.append('  // Title')
    root_name = esc(get_display_name(individuals[root_id]))
    dot.append(f'  label=<<FONT FACE="Amiri" POINT-SIZE="22"><B>شجرة عائلة {root_name}</B></FONT>>;')
    dot.append('  labelloc=t;')
    dot.append('  ')
    dot.append('  // Default node style - oval with photo placeholder')
    dot.append('  node [')
    dot.append('    shape=ellipse')
    dot.append('    style="filled"')
    dot.append('    width=1.3')
    dot.append('    height=0.9')
    dot.append('    penwidth=1.2')
    dot.append('    fontname="Amiri"')
    dot.append('    fontsize=10')
    dot.append('  ];')
    dot.append('  ')
    dot.append('  // Default edge style - no arrows, orthogonal')
    dot.append('  edge [')
    dot.append('    arrowhead=none')
    dot.append('    arrowtail=none')
    dot.append('    color="#8B7355"')
    dot.append('    penwidth=1.0')
    dot.append('  ];')
    dot.append('  ')
    
    # Create person nodes
    for pid in desc_ids:
        if pid not in individuals:
            continue
        indi = individuals[pid]
        name = esc(get_display_name(indi))
        dates = esc(get_dates(indi))
        
        if indi['sex'] == 'M':
            fillcolor = '#E8DDD0'  # Warm light brown for males
            bordercolor = '#8B7355'
        elif indi['sex'] == 'F':
            fillcolor = '#F0E4D8'  # Slightly lighter for females
            bordercolor = '#A0876C'
        else:
            fillcolor = '#E8E0D8'
            bordercolor = '#999'
        
        # Build label: name on top, dates below
        label = f'<{name}'
        if dates:
            label += f'<BR/><FONT POINT-SIZE="8" COLOR="#666666">{dates}</FONT>'
        label += '>'
        
        dot.append(f'  "{pid}" [label={label} fillcolor="{fillcolor}" color="{bordercolor}"];')
    
    # Create marriage/couple nodes and connections
    for fam_id, fam in families.items():
        husb_in = fam['husb'] in desc_ids if fam['husb'] else False
        wife_in = fam['wife'] in desc_ids if fam['wife'] else False
        children_in = [c for c in fam['children'] if c in desc_ids]
        
        if not (husb_in or wife_in):
            continue
        if not children_in and not (husb_in and wife_in):
            continue
        
        if husb_in and wife_in:
            # Marriage connector point
            mid = f'couple_{fam_id}'
            dot.append(f'  "{mid}" [shape=point width=0.01 height=0.01 label=""];')
            
            # Spouse horizontal connection (same rank)
            dot.append(f'  {{rank=same; "{fam["husb"]}"; "{mid}"; "{fam["wife"]}"}};')
            dot.append(f'  "{fam["husb"]}" -> "{mid}" [arrowhead=none];')
            dot.append(f'  "{mid}" -> "{fam["wife"]}" [arrowhead=none];')
            
            if children_in:
                # T-junction: drop from couple point to children
                junction = f'junction_{fam_id}'
                dot.append(f'  "{junction}" [shape=point width=0.01 height=0.01 label=""];')
                dot.append(f'  "{mid}" -> "{junction}" [arrowhead=none];')
                
                if len(children_in) > 1:
                    # Distribution bar
                    for child_id in children_in:
                        dot.append(f'  "{junction}" -> "{child_id}" [arrowhead=none];')
                    # Same rank for siblings
                    siblings = '; '.join(f'"{c}"' for c in children_in)
                    dot.append(f'  {{rank=same; {siblings}}};')
                else:
                    dot.append(f'  "{junction}" -> "{children_in[0]}" [arrowhead=none];')
        
        else:
            # Single parent visible
            parent_id = fam['husb'] if husb_in else fam['wife']
            for child_id in children_in:
                dot.append(f'  "{parent_id}" -> "{child_id}" [arrowhead=none];')
    
    dot.append('}')
    
    dotfile = outfile.replace('.png', '.dot')
    with open(dotfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(dot))
    
    import subprocess
    result = subprocess.run(
        ['dot', '-Tpng', '-Gdpi=150', dotfile, '-o', outfile],
        capture_output=True, text=True
    )
    if result.returncode != 0:
        print(f"  Warning: {result.stderr[:200]}")
    
    print(f"  Generated: {outfile} ({len(desc_ids)} people)")


def render_pedigree(individuals, families, root_id, outfile, max_depth=5):
    """Proper pedigree/ancestor chart."""
    anc_ids = get_ancestors(individuals, families, root_id, max_depth=max_depth)
    
    dot = []
    dot.append('digraph pedigree {')
    dot.append('  rankdir=BT;')  # Bottom to top — person at bottom, ancestors above
    dot.append('  splines=ortho;')
    dot.append('  nodesep=0.6;')
    dot.append('  ranksep=1.0;')
    dot.append('  bgcolor="#FDF8F0";')
    dot.append('  pad="0.5";')
    
    root_name = esc(get_display_name(individuals[root_id]))
    dot.append(f'  label=<<FONT FACE="Amiri" POINT-SIZE="22"><B>أسلاف {root_name}</B></FONT>>;')
    dot.append('  labelloc=t;')
    
    dot.append('  node [shape=ellipse style="filled" width=1.3 height=0.9 penwidth=1.2 fontname="Amiri" fontsize=10];')
    dot.append('  edge [arrowhead=none arrowtail=none color="#8B7355" penwidth=1.0];')
    
    for pid in anc_ids:
        if pid not in individuals:
            continue
        indi = individuals[pid]
        name = esc(get_display_name(indi))
        dates = esc(get_dates(indi))
        
        if indi['sex'] == 'M':
            fillcolor = '#E8DDD0'
            bordercolor = '#8B7355'
        elif indi['sex'] == 'F':
            fillcolor = '#F0E4D8'
            bordercolor = '#A0876C'
        else:
            fillcolor = '#E8E0D8'
            bordercolor = '#999'
        
        label = f'<{name}'
        if dates:
            label += f'<BR/><FONT POINT-SIZE="8" COLOR="#666666">{dates}</FONT>'
        label += '>'
        
        dot.append(f'  "{pid}" [label={label} fillcolor="{fillcolor}" color="{bordercolor}"];')
    
    for fam_id, fam in families.items():
        husb_in = fam['husb'] in anc_ids if fam['husb'] else False
        wife_in = fam['wife'] in anc_ids if fam['wife'] else False
        
        for child_id in fam['children']:
            if child_id in anc_ids:
                if husb_in and wife_in:
                    mid = f'couple_{fam_id}'
                    dot.append(f'  "{mid}" [shape=point width=0.01 height=0.01 label=""];')
                    dot.append(f'  {{rank=same; "{fam["husb"]}"; "{mid}"; "{fam["wife"]}"}};')
                    dot.append(f'  "{fam["husb"]}" -> "{mid}" [arrowhead=none];')
                    dot.append(f'  "{mid}" -> "{fam["wife"]}" [arrowhead=none];')
                    dot.append(f'  "{child_id}" -> "{mid}" [arrowhead=none];')
                else:
                    if husb_in:
                        dot.append(f'  "{child_id}" -> "{fam["husb"]}" [arrowhead=none];')
                    if wife_in:
                        dot.append(f'  "{child_id}" -> "{fam["wife"]}" [arrowhead=none];')
    
    dot.append('}')
    
    dotfile = outfile.replace('.png', '.dot')
    with open(dotfile, 'w', encoding='utf-8') as f:
        f.write('\n'.join(dot))
    
    import subprocess
    result = subprocess.run(
        ['dot', '-Tpng', '-Gdpi=150', dotfile, '-o', outfile],
        capture_output=True, text=True
    )
    if result.returncode != 0:
        print(f"  Warning: {result.stderr[:200]}")
    
    print(f"  Generated: {outfile} ({len(anc_ids)} people)")


if __name__ == '__main__':
    gedfile = sys.argv[1] if len(sys.argv) > 1 else 'alrasheed.ged'
    outdir = sys.argv[2] if len(sys.argv) > 2 else './output'
    
    print(f"Parsing {gedfile}...")
    individuals, families = parse_gedcom(gedfile)
    print(f"  Found {len(individuals)} individuals, {len(families)} families")
    
    # Find محمد رضا — best connected person
    root_id = None
    for pid, indi in individuals.items():
        if get_display_name(indi) == 'محمد رضا':
            root_id = pid
            break
    if not root_id:
        root_id = list(individuals.keys())[0]
    
    print(f"  Root: {get_display_name(individuals[root_id])} ({root_id})")
    os.makedirs(outdir, exist_ok=True)
    
    print("\n1. Descendant Tree (proper T-junction connectors)...")
    render_descendant_tree(individuals, families, root_id, os.path.join(outdir, 'descendant_v2.png'), max_depth=2)
    
    print("\n2. Pedigree / Ancestor Chart...")
    render_pedigree(individuals, families, root_id, os.path.join(outdir, 'pedigree_v2.png'), max_depth=5)
    
    print("\nDone!")
