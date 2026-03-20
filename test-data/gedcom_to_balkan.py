#!/usr/bin/env python3
"""Convert GEDCOM to BALKAN FamilyTreeJS JSON format.

BALKAN format:
{
    id: number,
    pids: [partner_ids],     // spouse/partner IDs
    mid: number,             // mother ID
    fid: number,             // father ID  
    name: "string",
    gender: "male"|"female",
    img: "url",
    dates: "1950 – 2020"
}
"""
import re
import json
import sys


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
                    'children': []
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
                if tag == 'NAME': indi['name'] = value.replace('/', '').strip()
                elif tag == 'SEX': indi['sex'] = value
                elif tag == 'DEAT': indi['deceased'] = True
                elif tag == 'FAMS': indi['fams'].append(value)
                elif tag == 'FAMC': indi['famc'].append(value)
            elif level == 2:
                if current_tag == 'NAME' and tag == 'GIVN': indi['given'] = value
                elif current_tag == 'NAME' and tag == 'SURN': indi['surname'] = value
                elif current_tag == 'BIRT' and tag == 'DATE':
                    ym = re.search(r'(\d{4})', value)
                    if ym: indi['birth_year'] = ym.group(1)
                elif current_tag == 'DEAT' and tag == 'DATE':
                    ym = re.search(r'(\d{4})', value)
                    if ym: indi['death_year'] = ym.group(1)
        
        elif current_entity == 'FAM' and current_id:
            fam = families[current_id]
            if level == 1:
                current_tag = tag
                if tag == 'HUSB': fam['husb'] = value
                elif tag == 'WIFE': fam['wife'] = value
                elif tag == 'CHIL': fam['children'].append(value)
    
    return individuals, families


def to_balkan(individuals, families):
    """Convert to BALKAN FamilyTreeJS format."""
    # Create numeric ID mapping
    id_map = {}
    for i, xref in enumerate(individuals.keys(), 1):
        id_map[xref] = i
    
    nodes = []
    for xref, indi in individuals.items():
        node = {
            'id': id_map[xref],
        }
        
        # Name
        name = indi.get('given') or indi.get('name') or '?'
        if indi.get('surname'):
            name = f"{name} {indi['surname']}"
        node['name'] = name.strip() or '?'
        
        # Gender
        if indi['sex'] == 'M':
            node['gender'] = 'male'
        elif indi['sex'] == 'F':
            node['gender'] = 'female'
        
        # Dates
        dates = ''
        if indi.get('birth_year'):
            dates = indi['birth_year']
        if indi.get('death_year'):
            dates += f" – {indi['death_year']}"
        elif indi.get('deceased') and dates:
            dates += ' – ✝'
        if dates:
            node['dates'] = dates
        
        # Tags for deceased
        if indi.get('deceased'):
            node['tags'] = ['deceased']
        
        # Find parents (from FAMC)
        for famc_id in indi.get('famc', []):
            if famc_id in families:
                fam = families[famc_id]
                if fam['husb'] and fam['husb'] in id_map:
                    node['fid'] = id_map[fam['husb']]
                if fam['wife'] and fam['wife'] in id_map:
                    node['mid'] = id_map[fam['wife']]
                break  # Only use first family
        
        # Find partners (from FAMS)
        pids = []
        for fams_id in indi.get('fams', []):
            if fams_id in families:
                fam = families[fams_id]
                if fam['husb'] and fam['husb'] != xref and fam['husb'] in id_map:
                    pids.append(id_map[fam['husb']])
                if fam['wife'] and fam['wife'] != xref and fam['wife'] in id_map:
                    pids.append(id_map[fam['wife']])
        if pids:
            node['pids'] = pids
        
        nodes.append(node)
    
    return nodes


if __name__ == '__main__':
    gedfile = sys.argv[1] if len(sys.argv) > 1 else 'alrasheed.ged'
    outfile = sys.argv[2] if len(sys.argv) > 2 else 'alrasheed_balkan.json'
    
    print(f"Parsing {gedfile}...")
    individuals, families = parse_gedcom(gedfile)
    print(f"  {len(individuals)} individuals, {len(families)} families")
    
    nodes = to_balkan(individuals, families)
    
    with open(outfile, 'w', encoding='utf-8') as f:
        json.dump(nodes, f, ensure_ascii=False, indent=2)
    
    print(f"  Written {len(nodes)} nodes to {outfile}")
