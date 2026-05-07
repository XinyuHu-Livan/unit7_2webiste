/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState, Suspense, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useCursor, PerspectiveCamera, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';

// Distribution algorithm for even points on a sphere
function getSphericalCoords(index: number, total: number, radius: number) {
  const phi = Math.acos(-1 + (2 * index) / total);
  const theta = Math.sqrt(total * Math.PI) * phi;

  return new THREE.Vector3(
    radius * Math.cos(theta) * Math.sin(phi),
    radius * Math.sin(theta) * Math.sin(phi),
    radius * Math.cos(phi)
  );
}

interface ImageItemProps {
  index: number;
  position: THREE.Vector3;
  url: string;
  date: string;
  onClick: () => void;
  onHover: (date: string | null) => void;
}

// Custom Shader Material for interactive blur, brightness and saturation
const ImageMaterial = ({ url, blur, brightness, saturation }: { url: string; blur: number; brightness: number; saturation: number }) => {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  const materialRef = useRef<any>(null);

  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    
    // Explicitly handle cross-origin if needed
    // loader.setCrossOrigin('anonymous');

    const loadTexture = (targetUrl: string, isFallback = false) => {
      loader.load(
        targetUrl,
        (tex) => {
          if (active) {
            tex.colorSpace = THREE.SRGBColorSpace;
            setTexture(tex);
          }
        },
        undefined,
        () => {
          if (active && !isFallback) {
            console.warn(`Failed to load texture: ${targetUrl}. Trying fallback.`);
            // Fallback to a placeholder if GitHub fails to respond or CORS blocks it
            loadTexture(`https://picsum.photos/seed/${encodeURIComponent(url)}/400/300`, true);
          }
        }
      );
    };

    loadTexture(url);
    return () => { active = false; };
  }, [url]);

  useFrame(() => {
    if (materialRef.current && texture) {
      // Smoothly interpolate values for fluid transitions
      materialRef.current.uniforms.uBlur.value = THREE.MathUtils.lerp(
        materialRef.current.uniforms.uBlur.value,
        blur,
        0.1
      );
      materialRef.current.uniforms.uBrightness.value = THREE.MathUtils.lerp(
        materialRef.current.uniforms.uBrightness.value,
        brightness,
        0.1
      );
      materialRef.current.uniforms.uSaturation.value = THREE.MathUtils.lerp(
        materialRef.current.uniforms.uSaturation.value,
        saturation,
        0.1
      );
    }
  });

  const shaderArgs = useMemo(() => {
    if (!texture) return null;
    return {
      uniforms: {
        uTexture: { value: texture },
        uBlur: { value: 0.0 },
        uBrightness: { value: 1.0 },
        uSaturation: { value: 0.0 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D uTexture;
        uniform float uBlur;
        uniform float uBrightness;
        uniform float uSaturation;

        void main() {
          vec2 texelSize = 1.0 / vec2(400.0, 300.0);
          vec4 color = vec4(0.0);
          
          // Optimized 5-tap blur
          if (uBlur > 0.1) {
            float b = uBlur * 0.5;
            color += texture2D(uTexture, vUv) * 0.4;
            color += texture2D(uTexture, vUv + vec2(b, 0.0) * texelSize) * 0.15;
            color += texture2D(uTexture, vUv - vec2(b, 0.0) * texelSize) * 0.15;
            color += texture2D(uTexture, vUv + vec2(0.0, b) * texelSize) * 0.15;
            color += texture2D(uTexture, vUv - vec2(0.0, b) * texelSize) * 0.15;
          } else {
            color = texture2D(uTexture, vUv);
          }

          // Apply saturation / grayscale
          float gray = dot(color.rgb, vec3(0.299, 0.587, 0.114));
          vec3 desaturated = vec3(gray);
          vec3 finalRGB = mix(desaturated, color.rgb, uSaturation);
          
          gl_FragColor = vec4(finalRGB * uBrightness, 1.0);
        }
      `
    };
  }, [texture]);

  if (!texture || !shaderArgs) return <meshBasicMaterial transparent opacity={0.05} color="#111" />;

  return <shaderMaterial ref={materialRef} args={[shaderArgs]} transparent />;
};

const ImageItem = ({ index, position, url, date, onClick, onHover }: ImageItemProps) => {
  const groupRef = useRef<THREE.Group>(null!);
  const meshRef = useRef<THREE.Mesh>(null!);
  const [hovered, setHovered] = useState(false);
  const { camera } = useThree((state) => state);

  const [visualState, setVisualState] = useState({ blur: 4.0, brightness: 0.6, saturation: 0.0 });

  // Floating animation and scale variation
  const offset = useMemo(() => Math.random() * Math.PI * 2, []);
  const speed = useMemo(() => 0.2 + Math.random() * 0.5, []);
  const amplitude = useMemo(() => 0.1 + Math.random() * 0.2, []);
  const baseScale = useMemo(() => 0.8 + Math.random() * 0.4, []);
  const rotationOffset = useMemo(() => new THREE.Euler(
    (Math.random() - 0.5) * 0.25, // Increased range for more organic feel
    (Math.random() - 0.5) * 0.25,
    (Math.random() - 0.5) * 0.1   // Less roll rotation to keep it mostly upright
  ), []);

  useCursor(hovered);

  useFrame((state) => {
    if (!groupRef.current || !meshRef.current) return;
    const time = state.clock.getElapsedTime();
    
    // 1. Subtle rhythmic movement
    const floatY = Math.sin(time * speed + offset) * amplitude;
    const floatX = Math.cos(time * speed * 0.4 + offset) * (amplitude * 0.5);
    
    groupRef.current.position.set(
      position.x + floatX,
      position.y + floatY,
      position.z
    );

    // 2. Billboarding: Face the center (0,0,0)
    groupRef.current.lookAt(0, 0, 0);
    
    // 3. Jitter and orientation (applied to mesh inside group)
    meshRef.current.rotation.x = rotationOffset.x;
    meshRef.current.rotation.y = rotationOffset.y;
    meshRef.current.rotation.z = rotationOffset.z;

    // 4. Interactive Visual Switching (Shader Props)
    const dist = groupRef.current.position.length();
    const normalizeDist = THREE.MathUtils.clamp((dist - 14) / 12, 0, 1);
    
    const targetBlur = hovered ? 1.0 : (2.0 + normalizeDist * 6.0);
    const targetBrightness = hovered ? 1.0 : (0.7 - normalizeDist * 0.4);
    const targetSaturation = hovered ? 0.3 : 0.0; // Ambient is mono, hover introduces a ghost of color

    setVisualState({ blur: targetBlur, brightness: targetBrightness, saturation: targetSaturation });

    // 5. Scale transition
    const targetScale = hovered ? baseScale * 1.5 : baseScale;
    meshRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, 1), 0.1);
  });

  return (
    <group ref={groupRef}>
      <mesh
        ref={meshRef}
        onPointerOver={() => {
          setHovered(true);
          onHover(date);
        }}
        onPointerOut={() => {
          setHovered(false);
          onHover(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        <planeGeometry args={[1.5, 1]} />
        <ImageMaterial 
          url={url} 
          blur={visualState.blur} 
          brightness={visualState.brightness} 
          saturation={visualState.saturation}
        />
      </mesh>

      <AnimatePresence>
        {hovered && (
          <Html 
            distanceFactor={10} 
            position={[0, -0.8, 0.05]} 
            center 
            transform
          >
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 5 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
              className="pointer-events-none select-none"
            >
              <span className="text-[10px] text-white font-light uppercase tracking-[0.5em] whitespace-nowrap drop-shadow-xl">
                {date}
              </span>
            </motion.div>
          </Html>
        )}
      </AnimatePresence>
    </group>
  );
};

// Custom first-person look-around controls with improved dynamics and radial zoom
const LookAroundControls = () => {
  const { camera, gl } = useThree((state) => state);
  const dragging = useRef(false);
  const rotation = useRef({ x: 0, y: 0 });
  const velocity = useRef({ x: 0, y: 0 });
  
  // Zoom/Dolly state
  const dollyPos = useRef(0);
  const targetDollyPos = useRef(0);
  
  // Constants for movement
  const SENSITIVITY = 0.003;
  const AUTO_ROTATE_SPEED = 0.08; 
  const FRICTION = 0.92; 
  const ZOOM_SENSITIVITY = 0.005;
  const DOLLY_MIN = -5; // Allow receding slightly back
  const DOLLY_MAX = 10; // Allow approaching images (which start at R=14)
  const DOLLY_FRICTION = 0.1;

  useEffect(() => {
    camera.rotation.order = 'YXZ';
    
    const onMouseDown = (e: MouseEvent) => {
      // Small optimization: only rotate if left clicking
      if (e.button === 0) dragging.current = true;
    };

    const onMouseUp = () => {
      dragging.current = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      
      const deltaX = e.movementX * SENSITIVITY;
      const deltaY = e.movementY * SENSITIVITY;

      velocity.current.y = -deltaX;
      velocity.current.x = -deltaY;
    };

    const onWheel = (e: WheelEvent) => {
      targetDollyPos.current -= e.deltaY * ZOOM_SENSITIVITY;
      targetDollyPos.current = Math.max(DOLLY_MIN, Math.min(DOLLY_MAX, targetDollyPos.current));
    };

    gl.domElement.addEventListener('mousedown', onMouseDown);
    gl.domElement.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);

    return () => {
      gl.domElement.removeEventListener('mousedown', onMouseDown);
      gl.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [camera, gl]);

  useFrame((state, delta) => {
    rotation.current.y += velocity.current.y;
    rotation.current.x += velocity.current.x;

    velocity.current.x *= FRICTION;
    velocity.current.y *= FRICTION;

    dollyPos.current = THREE.MathUtils.lerp(dollyPos.current, targetDollyPos.current, DOLLY_FRICTION);
    
    if (!dragging.current) {
      const sway = Math.sin(state.clock.getElapsedTime() * 0.5) * 0.0005;
      rotation.current.y += (AUTO_ROTATE_SPEED * delta) + sway;
      rotation.current.x += Math.cos(state.clock.getElapsedTime() * 0.3) * 0.0001;
    }

    rotation.current.x = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, rotation.current.x));
    
    camera.rotation.x = rotation.current.x;
    camera.rotation.y = rotation.current.y;

    camera.position.set(0, 0, 0);
    camera.translateZ(-dollyPos.current);
  });

  return null;
};

const CustomCursor = ({ isHovering }: { isHovering: boolean }) => {
  const [position, setPosition] = useState({ x: -100, y: -100 });
  const [clicking, setClicking] = useState(false);
  const [visible, setVisible] = useState(false);
  const cursorRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const update = () => {
      setPosition(prev => ({
        x: prev.x + (cursorRef.current.x - prev.x) * 0.25,
        y: prev.y + (cursorRef.current.y - prev.y) * 0.25
      }));
      rafRef.current = requestAnimationFrame(update);
    };

    const onMouseMove = (e: MouseEvent) => {
      cursorRef.current = { x: e.clientX, y: e.clientY };
      if (!visible) setVisible(true);
    };

    const onMouseDown = () => setClicking(true);
    const onMouseUp = () => setClicking(false);
    const onMouseLeave = () => setVisible(false);
    const onMouseEnter = () => setVisible(true);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    document.addEventListener('mouseleave', onMouseLeave);
    document.addEventListener('mouseenter', onMouseEnter);
    
    rafRef.current = requestAnimationFrame(update);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('mouseleave', onMouseLeave);
      document.removeEventListener('mouseenter', onMouseEnter);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [visible]);

  return (
    <div
      id="custom-cursor"
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        width: '12px',
        height: '12px',
        pointerEvents: 'none',
        zIndex: 9999,
        mixBlendMode: 'difference',
        transform: `translate3d(${position.x - 6}px, ${position.y - 6}px, 0) scale(${clicking ? 0.7 : (isHovering ? 1.2 : 1)})`,
        transition: 'transform 0.15s ease-out, opacity 0.2s',
        opacity: visible ? (isHovering ? 1.0 : 0.6) : 0,
      }}
    >
      <div style={{ position: 'absolute', left: '5.5px', top: 0, width: '1px', height: '12px', backgroundColor: 'white' }} />
      <div style={{ position: 'absolute', left: 0, top: '5.5px', width: '12px', height: '1px', backgroundColor: 'white' }} />
    </div>
  );
};


const SphereContent = ({ onSelect, onHover }: { onSelect: (img: any) => void; onHover: (date: string | null) => void }) => {
  const totalCount = 150;
  const minRadius = 14;
  const maxRadius = 30; // Slightly larger outer radius for more depth with 150 items
  const GITHUB_ROOT = 'https://raw.githubusercontent.com/XinyuHu-Livan/Unit7-2website/main/';

  const images = useMemo(() => {
    // 46 Source filenames provided by the user across two batches
    const filenames = [
      '01:03:2024.png', '01:04:2024.png', '01:05:2024.png', '01:07:2025.png', '02:02:2024.png',
      '02:05:2024.png', '02:05:2025.png', '02:06:2024.png', '02:06:2025.png', '03:02:2024.png',
      '03:03:2024.png', '03:04:2025.png', '03:06:2024.png', '04:02:2025.png', '04:03:2024.png',
      '04:05:2024.png', '04:06:2024.png', '05:05:2024.png', '06:02:2024.png', '08:02:2024.png',
      '08:04:2024.png', '08:05:2024.png', '08:06:2024.png', '10:02:2024.png', '10:02:2026.png',
      '10:03:2025.png', '10:05:2024.png', '11:05:2024.png', '12:08:2025.png', '14:05:2024.png',
      '14:06:2024.png', '15:01:2025.png', '15:03:2024.png', '17:01:2024.png', '17:02:2024.png',
      '17:05:2024.png', '18:04:2024.png', '20:03:2024.png', '20:05:2024.png', '20:08:2025.png',
      '24:01:2025.png', '27:05:2024.png', '30:01:2026.png', '30:04:2024.png', '30:05:2024.png',
      '30:10:2025.png'
    ];

    const remarks = [
      'Captured in the early light of the digital spring.',
      'A persistent fragment of architectural history.',
      'Surface patterns recovered from the metadata stream.',
      'Transient beauty frozen in a named relic.',
      'Evidence of structural integrity in the void.'
    ];

    // Function to construct properly encoded URLs
    const getUrl = (name: string) => `${GITHUB_ROOT}${encodeURIComponent(name)}`;

    const SPECIFIC_REMARKS: Record<string, string> = {
      '01:03:2024.png': 'I saved it in case I might need to check the information later.',
      '01:04:2024.png': 'I saved it in case I might need to check the poster details later.',
      '01:05:2024.png': 'I saved it in case I might need to check the information later.',
      '01:07:2025.png': 'I saved it in case I might want to upload it to GPT for translation later.',
      '02:02:2024.png': 'I saved it in case I might want to upload it to GPT for translation later.',
      '02:05:2024.png': 'I saved it in case I need to check council tax information later.',
      '02:06:2024.png': 'I saved it because I thought I could use it to compare my running pace later.',
      '02:06:2025.png': 'I saved it because I thought I might need to check these academic requirements later.',
      '03:02:2024.png': 'I saved it because I thought I might need to check outfit ideas later.',
      '03:03:2024.png': 'I saved it because I thought I might need to check outfit ideas later.',
      '03:04:2025.png': 'I saved it because I thought I could use it as material for a future project.',
      '03:06:2024.png': 'I saved it because I thought I could check it for travel tips when I go to Japan.',
      '04:02:2025.png': 'I saved it because I thought I might need this information when I go to the airport in the future.',
      '04:03:2024.png': 'I saved it because I thought I could use it as material for a future project.',
      '04:05:2024.png': 'I saved it because I wanted to scan it at the time, but then I just left it in my photo album.',
      '04:06:2024.png': 'I saved it because I thought I could check it for travel tips when I go to Japan.',
      '05:05:2024.png': 'I saved it because I thought I might use it when I work out in the future.',
      '06:02:2024.png': 'I saved it because I thought I could use it as material for a future project.',
      '08:02:2024.png': 'I saved it because I thought I might need it when splitting bills with my roommate in the future.',
      '08:04:2024.png': 'I saved it because I thought this website was really useful and I might use it again in the future.',
      '08:05:2024.png': 'I saved it because I thought I could refer to it when choosing a restaurant in the future.',
      '08:06:2024.png': 'I saved it because I thought I could use it as material for a future project.',
      '10:02:2024.png': 'I saved it because I thought I could use it as material for a future project.',
      '10:02:2026.png': 'I saved it because I thought I could use this tutorial to make a sachet in the future.',
      '10:03:2025.png': 'I saved it because I thought I could use it as material for a future project.',
      '10:05:2024.png': 'I saved it because I thought this image was really interesting and I could share it with my friends later.',
      '11:05:2024.png': 'I saved it because I thought I could refer to this tutorial when cooking in the future.',
      '12:08:2025.png': 'These are alarms I set on my phone. After setting them, I don’t delete them, which ends up leaving a lot of duplicates.',
      '14:05:2024.png': 'I saved it because I wanted to show my friend that I wasn’t slacking off, it was just that the boxing gym was closed that day.',
      '14:06:2024.png': 'I saved it because I wanted to show off that I earned a fitness badge.',
      '15:01:2025.png': 'I saved it because I thought this image was really interesting and I could share it with my friends later.',
      '15:03:2024.png': 'I saved it in case I might need to check the information later.',
      '17:01:2024.png': 'I saved it in case I might want to order from them in the future.',
      '17:02:2024.png': 'I saved it in case I might want to order from them in the future.',
      '17:05:2024.png': 'I saved it because I wanted to scan it at the time, but then I just left it in my photo album.',
      '18:04:2024.png': 'I saved it in case I might need to check the information later.',
      '20:03:2024.png': 'I saved it because I thought I could use it as material for a future project.',
      '20:05:2024.png': 'I saved it in case I might want to order from them in the future.',
      '20:08:2025.png': 'I saved it because I thought I could use this tutorial to make a sachet in the future.',
      '24:01:2025.png': 'I saved it because I wanted to show my friend how expensive it is to rent a power bank at this place.',
      '27:05:2024.png': 'I saved it because I thought the wine was really good, and I wanted to remember the brand so I could buy it again later.',
      '30:01:2026.png': 'I saved it because I thought I might include it in my portfolio in the future.',
      '30:04:2024.png': 'I saved it in case I might need to check the information later.',
      '30:05:2024.png': 'I saved it because I thought this cleanser was really good, so I took a screenshot to make it easier to repurchase later.',
      '30:10:2025.png': 'I saved it because I thought I might need to check these academic requirements later.'
    };

    // Generate base data from provided 46 files
    const baseData = filenames.map((name, i) => {
      const remark = SPECIFIC_REMARKS[name] || remarks[i % remarks.length];
      
      return {
        url: getUrl(name),
        author: 'Xinyu Hu',
        remarks: remark,
        date: name.replace('.png', '').replace(/:/g, '.') // Formatting date for display
      };
    });

    // Create exactly 150 items by looping through the 46 base images ~3.26 times
    const duplicatedData = Array.from({ length: 150 }).map((_, i) => ({
      ...baseData[i % baseData.length],
      id: i,
    }));

    // Create a pool of 150 positions with randomized radial offsets
    const positionPool = Array.from({ length: totalCount }).map((_, i) => {
      const t = Math.random();
      // Increase radius randomness and variation
      const r = minRadius + (t * t) * (maxRadius - minRadius) + (Math.random() - 0.5) * 2;
      return getSphericalCoords(i, totalCount, r);
    });

    // Shuffle positions to avoid sequential clustering
    for (let i = positionPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [positionPool[i], positionPool[j]] = [positionPool[j], positionPool[i]];
    }

    return duplicatedData.map((item, i) => ({
      ...item,
      pos: positionPool[i]
    }));
  }, []);

  return (
    <>
      {images.map((img) => (
        <ImageItem 
          key={img.id} 
          index={img.id} 
          position={img.pos} 
          url={img.url} 
          date={img.date}
          onClick={() => onSelect(img)}
          onHover={onHover}
        />
      ))}
    </>
  );
};

export default function App() {
  const [selectedImage, setSelectedImage] = useState<any>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [isHoveringGlobal, setIsHoveringGlobal] = useState(false);

  return (
    <div className="w-full h-screen bg-black overflow-hidden relative font-sans cursor-none">
      <CustomCursor isHovering={isHoveringGlobal || !!hoveredDate} />
      
      {/* Vignette Overlay: Darker and smoother */}
      <div className="absolute inset-0 pointer-events-none z-10 bg-[radial-gradient(circle,transparent_15%,black_100%)] opacity-90" />

      <Canvas dpr={[1, 2]}>
        <PerspectiveCamera 
          makeDefault 
          position={[0, 0, 0]} 
          fov={85} 
        />
        <color attach="background" args={['#000000']} />
        
        <ambientLight intensity={0.4} />
        <pointLight position={[5, 10, 5]} intensity={0.8} />
        
        <Suspense fallback={null}>
          <SphereContent onSelect={setSelectedImage} onHover={setHoveredDate} />
        </Suspense>
        
        {!selectedImage && <LookAroundControls />}
        
        {/* Soft fog to blend the edges - adjusted for maxRadius 30 */}
        <fog attach="fog" args={['#000000', 12, 40]} />
      </Canvas>

      <AnimatePresence>
        {selectedImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="absolute inset-0 z-50 flex bg-black/95 backdrop-blur-md"
          >
            {/* Close Button */}
            <motion.button
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1, duration: 0.4 }}
              onMouseEnter={() => setIsHoveringGlobal(true)}
              onMouseLeave={() => setIsHoveringGlobal(false)}
              onClick={() => {
                setSelectedImage(null);
                setIsHoveringGlobal(false);
              }}
              className="absolute top-10 left-10 z-[60] text-white/40 hover:text-white transition-all group flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center group-hover:border-white/40 transition-colors">
                <X size={18} />
              </div>
              <span className="text-[10px] tracking-[0.4em] uppercase font-light">Return to Collection</span>
            </motion.button>


            {/* Left Side: Image */}
            <div className="flex-1 h-full flex items-center justify-center p-20">
              <motion.div
                initial={{ scale: 0.95, opacity: 0, filter: 'blur(20px) grayscale(100%)' }}
                animate={{ scale: 1, opacity: 1, filter: 'blur(0px) grayscale(0%)' }}
                transition={{ delay: 0.1, duration: 0.8, type: 'spring', damping: 25 }}
                className="relative w-full max-w-2xl aspect-[4/3] rounded-lg overflow-hidden shadow-2xl border border-white/5"
              >
                <img 
                  src={selectedImage.url} 
                  alt="Detail" 
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    if (!target.src.includes('picsum.photos')) {
                      target.src = `https://picsum.photos/seed/${encodeURIComponent(selectedImage.url)}/1200/900`;
                    }
                  }}
                />
              </motion.div>
            </div>

            {/* Right Side: Info Panel */}
            <div className="w-[45%] h-full flex flex-col justify-center px-20 border-l border-white/5">
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2, duration: 0.4 }}
                className="max-w-md"
              >
                <div className="mb-12">
                  <h2 className="text-white text-5xl font-serif font-light tracking-tight mb-2">
                    {selectedImage.date}
                  </h2>
                  <div className="h-0.5 w-12 bg-white/20" />
                </div>

                <div className="space-y-10">
                  <section>
                    <h3 className="text-white/20 text-[10px] uppercase tracking-[0.4em] mb-3">Saved By</h3>
                    <p className="text-white text-lg font-light tracking-wide">{selectedImage.author}</p>
                  </section>

                  <section>
                    <h3 className="text-white/20 text-[10px] uppercase tracking-[0.4em] mb-3">Remarks</h3>
                    <p className="text-white/60 text-sm leading-relaxed font-light font-sans italic quote">
                      "{selectedImage.remarks}"
                    </p>
                  </section>

                  <div className="pt-10">
                    <p className="text-white/10 text-[9px] uppercase tracking-[0.5em] font-mono">
                      LAT: 40.7128° N<br />
                      LON: 74.0060° W<br />
                      ID: {selectedImage.id.toString(16).padStart(4, '0').toUpperCase()}
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
