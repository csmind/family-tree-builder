import { useState, useEffect, useCallback } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import PersonNode from './PersonNode';
import { buildFamilyLayout } from './familyLayout';
import './index.css';

const nodeTypes = { person: PersonNode };

function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [stats, setStats] = useState('Loading...');

  useEffect(() => {
    const t0 = performance.now();
    
    fetch('/family-data.json')
      .then(r => r.json())
      .then(data => {
        const t1 = performance.now();
        
        const { nodes: layoutNodes, edges: layoutEdges } = buildFamilyLayout(data);
        
        const t2 = performance.now();
        
        setNodes(layoutNodes);
        setEdges(layoutEdges);
        
        setStats(
          `${data.length} people | Parse: ${Math.round(t1-t0)}ms | Layout: ${Math.round(t2-t1)}ms | Total: ${Math.round(t2-t0)}ms`
        );
      })
      .catch(err => setStats('Error: ' + err.message));
  }, []);

  return (
    <div style={{ width: '100vw', height: '100vh', background: '#0f1117' }}>
      {/* Header */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 10,
        padding: '12px 20px',
        background: 'linear-gradient(180deg, #0f1117 0%, #0f1117ee 80%, transparent 100%)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <h1 style={{ fontSize: 16, fontWeight: 600, color: '#e2e8f0' }}>
          🌳 عائلة الرشيد — Alrasheed Family Tree
        </h1>
        <span style={{ fontSize: 12, color: '#64748b' }}>{stats}</span>
      </div>

      {/* React Flow Canvas */}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.05}
        maxZoom={2}
        proOptions={{ hideAttribution: false }}
        style={{ background: '#0f1117' }}
      >
        <Background color="#1e293b" gap={40} size={1} />
        <Controls 
          position="bottom-right"
          style={{ 
            background: '#1e293b', 
            borderColor: '#334155',
            color: '#e2e8f0',
          }} 
        />
        <MiniMap
          nodeColor={(node) => {
            if (node.data?.gender === 'male') return '#4A90D9';
            if (node.data?.gender === 'female') return '#D94A8C';
            return '#888';
          }}
          maskColor="rgba(15, 17, 23, 0.8)"
          style={{
            background: '#1e293b',
            border: '1px solid #334155',
          }}
          position="bottom-left"
        />
      </ReactFlow>
    </div>
  );
}

export default App;
