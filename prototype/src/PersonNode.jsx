import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';

const PersonNode = memo(({ data }) => {
  const isMale = data.gender === 'male';
  const isFemale = data.gender === 'female';
  
  const borderColor = isMale ? '#4A90D9' : isFemale ? '#D94A8C' : '#888';
  const bgGradient = isMale 
    ? 'linear-gradient(135deg, #1a2a4a 0%, #1e3a5f 100%)'
    : isFemale 
    ? 'linear-gradient(135deg, #3a1a2e 0%, #4a1e3a 100%)'
    : 'linear-gradient(135deg, #2a2a2a 0%, #333 100%)';

  const silhouetteColor = isMale ? '#4A90D9' : isFemale ? '#D94A8C' : '#888';

  return (
    <div style={{
      background: bgGradient,
      border: `2px solid ${borderColor}`,
      borderRadius: '50%',
      width: 90,
      height: 90,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      boxShadow: `0 2px 8px rgba(0,0,0,0.3), 0 0 0 1px ${borderColor}22`,
    }}>
      {/* Silhouette icon */}
      <div style={{
        width: 36,
        height: 36,
        borderRadius: '50%',
        background: `${silhouetteColor}33`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 2,
      }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill={silhouetteColor}>
          <circle cx="12" cy="8" r="4"/>
          <path d="M12 14c-6 0-8 3-8 5v1h16v-1c0-2-2-5-8-5z"/>
        </svg>
      </div>
      
      {/* Name below the circle (outside) */}
      <div style={{
        position: 'absolute',
        bottom: -22,
        left: '50%',
        transform: 'translateX(-50%)',
        whiteSpace: 'nowrap',
        fontSize: 10,
        fontWeight: 600,
        color: '#e2e8f0',
        textAlign: 'center',
        direction: 'rtl',
        maxWidth: 120,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}>
        {data.name || '?'}
      </div>
      
      {/* Dates */}
      {data.dates && (
        <div style={{
          position: 'absolute',
          bottom: -34,
          left: '50%',
          transform: 'translateX(-50%)',
          whiteSpace: 'nowrap',
          fontSize: 8,
          color: '#94a3b8',
          textAlign: 'center',
        }}>
          {data.dates}
        </div>
      )}

      {/* Connection handles */}
      <Handle type="target" position={Position.Top} style={{ background: borderColor, width: 6, height: 6, border: 'none' }} />
      <Handle type="source" position={Position.Bottom} style={{ background: borderColor, width: 6, height: 6, border: 'none' }} />
      <Handle type="source" position={Position.Left} id="partner-left" style={{ background: '#FFD700', width: 4, height: 4, border: 'none' }} />
      <Handle type="target" position={Position.Right} id="partner-right" style={{ background: '#FFD700', width: 4, height: 4, border: 'none' }} />
    </div>
  );
});

PersonNode.displayName = 'PersonNode';
export default PersonNode;
