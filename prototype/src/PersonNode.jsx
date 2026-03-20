import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';

const PersonNode = memo(({ data }) => {
  const isMale = data.gender === 'male';
  const isFemale = data.gender === 'female';
  
  const accentColor = isMale ? '#4A90D9' : isFemale ? '#D94A8C' : '#888';
  const bgColor = isMale ? '#162544' : isFemale ? '#2d1527' : '#1e1e2e';
  const borderColor = isMale ? '#2a5a9a' : isFemale ? '#7a2a5a' : '#444';

  return (
    <div style={{
      width: 120,
      background: bgColor,
      border: `1.5px solid ${borderColor}`,
      borderRadius: 12,
      padding: '10px 8px 8px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      boxShadow: `0 4px 12px rgba(0,0,0,0.3)`,
      position: 'relative',
    }}>
      {/* Avatar circle */}
      <div style={{
        width: 44,
        height: 44,
        borderRadius: '50%',
        background: `${accentColor}22`,
        border: `2px solid ${accentColor}55`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 6,
      }}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill={accentColor}>
          <circle cx="12" cy="8" r="4"/>
          <path d="M12 14c-6 0-8 3-8 5v1h16v-1c0-2-2-5-8-5z"/>
        </svg>
      </div>
      
      {/* Name */}
      <div style={{
        fontSize: 13,
        fontWeight: 600,
        color: '#e2e8f0',
        textAlign: 'center',
        direction: 'rtl',
        lineHeight: 1.3,
        maxWidth: 110,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}>
        {data.name || '?'}
      </div>
      
      {/* Dates */}
      {data.dates && (
        <div style={{
          fontSize: 11,
          color: '#94a3b8',
          textAlign: 'center',
          marginTop: 2,
        }}>
          {data.dates}
        </div>
      )}

      {/* Gender indicator bar at top */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: 12,
        right: 12,
        height: 2,
        borderRadius: '0 0 2px 2px',
        background: accentColor,
      }} />

      {/* Handles */}
      <Handle 
        type="target" 
        position={Position.Top} 
        style={{ background: '#6B7280', width: 6, height: 6, border: 'none', top: -3 }} 
      />
      <Handle 
        type="source" 
        position={Position.Bottom} 
        style={{ background: '#6B7280', width: 6, height: 6, border: 'none', bottom: -3 }} 
      />
      <Handle 
        type="source" 
        position={Position.Right} 
        id="partner-left" 
        style={{ background: '#D4AF37', width: 5, height: 5, border: 'none' }} 
      />
      <Handle 
        type="target" 
        position={Position.Left} 
        id="partner-right" 
        style={{ background: '#D4AF37', width: 5, height: 5, border: 'none' }} 
      />
    </div>
  );
});

PersonNode.displayName = 'PersonNode';
export default PersonNode;
