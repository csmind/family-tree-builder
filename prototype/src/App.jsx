import { useState, useEffect } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import PersonNode from './PersonNode';
import SearchBar from './SearchBar';
import { buildFamilyLayout } from './familyLayout';
import './index.css';

const nodeTypes = { person: PersonNode };

function FlowCanvas() {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [stats, setStats] = useState('Loading...');

  useEffect(() => {
    const t0 = performance.now();
    
    fetch('/family-data.json')
      .then(r => r.json())
      .then(data => {
        const t1 = performance.now();
        const result = buildFamilyLayout(data);
        const { nodes: layoutNodes, edges: layoutEdges } = result;
        const t2 = performance.now();
        
        setNodes(layoutNodes);
        setEdges(layoutEdges);
        
        setStats(
          `${result.visibleCount}/${result.totalCount} people | Layout: ${Math.round(t2-t1)}ms`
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
        padding: '10px 20px',
        background: 'linear-gradient(180deg, #0f1117 0%, #0f1117ee 80%, transparent 100%)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <h1 style={{ fontSize: 15, fontWeight: 600, color: '#e2e8f0' }}>
          🌳 عائلة الرشيد
        </h1>
        <span style={{ fontSize: 11, color: '#475569' }}>{stats}</span>
      </div>

      {/* Search */}
      <SearchBar nodes={nodes} />

      {/* Canvas */}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        defaultViewport={{ x: 700, y: 50, zoom: 0.45 }}
        minZoom={0.02}
        maxZoom={3}
        proOptions={{ hideAttribution: false }}
        style={{ background: '#0f1117' }}
        nodesDraggable={false}
        nodesConnectable={false}
      >
        <Background color="#1a1f2e" gap={50} size={1} />
        <Controls 
          position="bottom-right"
          style={{ background: '#1e293b', borderColor: '#334155' }} 
        />
        <MiniMap
          nodeColor={(node) => {
            if (node.data?.gender === 'male') return '#4A90D9';
            if (node.data?.gender === 'female') return '#D94A8C';
            return '#888';
          }}
          maskColor="rgba(15, 17, 23, 0.85)"
          style={{ background: '#1e293b', border: '1px solid #334155' }}
          position="bottom-left"
          pannable
          zoomable
        />
      </ReactFlow>
    </div>
  );
}

function App() {
  return (
    <ReactFlowProvider>
      <FlowCanvas />
    </ReactFlowProvider>
  );
}

export default App;
