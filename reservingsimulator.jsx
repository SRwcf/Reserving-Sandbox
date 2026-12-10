import { useState, useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";

const N = 8;
const YEARS = [2017,2018,2019,2020,2021,2022,2023,2024];
const DEV = [12,24,36,48,60,72,84,96];

const seed = (s) => { let v=s%2147483647||1; return ()=>{ v=(v*16807)%2147483647; return(v-1)/2147483646; }; };

const LOBS = {
  motor_od: {
    name:"Motor Own Damage", basePrem:100e6, premGr:0.05, 
    // incremental % of ultimate emerging at each dev period
    incInc:[.75,.17,.05,.02,.005,.003,.001,.001], paidInc:[.60,.25,.09,.04,.005,.003,.001,.001],
    rptCtInc:[.82,.11,.04,.02,.005,.003,.001,.001], clsCtInc:[.50,.28,.11,.06,.03,.01,.005,.005],
    baseCt:5000, ctGr:0.03,
    baseLR:0.65, lrVol:0.04,  // mean LR and std dev across years
    devVol:0.06,  // how much dev patterns vary year-to-year (low for short tail)
    sevTrend:0.03,  // annual severity trend
  },
  property: {
    name:"Property / Fire", basePrem:80e6, premGr:0.06,
    incInc:[.70,.20,.06,.02,.005,.003,.001,.001], paidInc:[.55,.27,.11,.04,.01,.003,.001,.001],
    rptCtInc:[.78,.13,.05,.02,.005,.003,.001,.001], clsCtInc:[.45,.28,.13,.07,.04,.02,.005,.005],
    baseCt:3000, ctGr:0.04,
    baseLR:0.55, lrVol:0.08,  // higher vol — cat years
    devVol:0.10,  // cat years shift development
    sevTrend:0.04,
    catYears:[2],  // index 2 = 2019 gets a cat loading
    catLoading:0.35,
  },
  motor_tp: {
    name:"Motor Third-Party Liability", basePrem:120e6, premGr:0.04,
    incInc:[.40,.18,.12,.10,.07,.06,.04,.03], paidInc:[.20,.18,.14,.13,.11,.09,.08,.07],
    rptCtInc:[.60,.16,.10,.06,.04,.02,.01,.01], clsCtInc:[.15,.17,.16,.14,.12,.10,.08,.08],
    baseCt:8000, ctGr:0.03,
    baseLR:0.74, lrVol:0.07,  // more volatile
    devVol:0.15,  // significant year-to-year dev variation
    sevTrend:0.05,
  },
  gen_liab: {
    name:"General Liability", basePrem:60e6, premGr:0.03,
    incInc:[.30,.15,.12,.10,.09,.08,.07,.09], paidInc:[.12,.13,.13,.12,.12,.11,.10,.17],
    rptCtInc:[.55,.15,.10,.08,.05,.03,.02,.02], clsCtInc:[.10,.15,.15,.14,.12,.12,.10,.12],
    baseCt:2000, ctGr:0.02,
    baseLR:0.70, lrVol:0.08,
    devVol:0.18,  // highest dev volatility
    sevTrend:0.06,
  }
};

function generateData(cfg, dataSeed) {
  const rng = seed(dataSeed);
  const gauss = () => {
    // Box-Muller transform for normal distribution
    const u1 = rng(), u2 = rng();
    return Math.sqrt(-2*Math.log(Math.max(u1,1e-10))) * Math.cos(2*Math.PI*u2);
  };
  
  const prem = YEARS.map((_,i) => Math.round(cfg.basePrem * Math.pow(1+cfg.premGr, i) * (1 + gauss()*0.02)));
  
  // Generate loss ratios with real volatility
  const lrs = YEARS.map((_,i) => {
    let lr = cfg.baseLR + gauss() * cfg.lrVol;
    // Apply cat loading if applicable
    if(cfg.catYears && cfg.catYears.includes(i)) {
      lr += cfg.catLoading;
    }
    return Math.max(0.25, Math.min(1.1, lr));
  });
  
  const ultLoss = prem.map((p,i) => Math.round(p * lrs[i]));
  const ultCt = YEARS.map((_,i) => Math.round(cfg.baseCt * Math.pow(1+cfg.ctGr, i) * (1 + gauss()*0.04)));
  
  // Build triangles using incremental percentages with per-year perturbation
  // This guarantees monotonically increasing cumulative values (no negative development)
  const mkTri = (ults, incPat, devVol) => {
    const tri = Array.from({length:N}, ()=>Array(N).fill(null));
    for(let i=0;i<N;i++) {
      const avail = N - i;
      // Perturb the incremental pattern for this accident year
      const perturbedInc = incPat.map((p,j) => {
        const noise = 1 + gauss() * devVol * (j < 2 ? 1.0 : 1.5); // more noise in later periods
        return Math.max(0.001, p * noise);
      });
      // Normalize so it sums to ~1.0 (allow slight over/under for realism)
      const totalPat = perturbedInc.reduce((s,v)=>s+v,0);
      const scale = (0.97 + rng()*0.06) / totalPat; // target 97-103% of ultimate
      
      let cumulative = 0;
      for(let j=0;j<avail;j++) {
        cumulative += perturbedInc[j] * scale * ults[i];
        tri[i][j] = Math.round(Math.max(cumulative, (tri[i][j-1]||0) + 1));
      }
    }
    return tri;
  };
  
  // Build count triangles similarly but with less noise
  const mkCtTri = (ults, incPat) => {
    const tri = Array.from({length:N}, ()=>Array(N).fill(null));
    for(let i=0;i<N;i++) {
      const avail = N - i;
      const perturbedInc = incPat.map((p,j) => {
        const noise = 1 + gauss() * cfg.devVol * 0.5;
        return Math.max(0.001, p * noise);
      });
      const totalPat = perturbedInc.reduce((s,v)=>s+v,0);
      const scale = (0.98 + rng()*0.04) / totalPat;
      
      let cumulative = 0;
      for(let j=0;j<avail;j++) {
        cumulative += perturbedInc[j] * scale * ults[i];
        tri[i][j] = Math.round(Math.max(cumulative, (tri[i][j-1]||0) + 1));
      }
    }
    return tri;
  };
  
  const incurred = mkTri(ultLoss, cfg.incInc, cfg.devVol);
  const paid = mkTri(ultLoss, cfg.paidInc, cfg.devVol);
  const rptCounts = mkCtTri(ultCt, cfg.rptCtInc);
  const clsCounts = mkCtTri(ultCt, cfg.clsCtInc);
  
  // Ensure paid <= incurred at every cell
  for(let i=0;i<N;i++) {
    for(let j=0;j<N-i;j++) {
      if(paid[i][j] !== null && incurred[i][j] !== null) {
        paid[i][j] = Math.min(paid[i][j], incurred[i][j]);
      }
      if(clsCounts[i][j] !== null && rptCounts[i][j] !== null) {
        clsCounts[i][j] = Math.min(clsCounts[i][j], rptCounts[i][j]);
      }
    }
  }
  
  return {
    premium: prem, incurred, paid, rptCounts, clsCounts,
    ultLoss, ultCt, lrs
  };
}

function applyScenarios(data, caseStr, caseStrDeg, paySpd, paySpdDeg) {
  const d = {
    premium: [...data.premium],
    incurred: data.incurred.map(r=>[...r]),
    paid: data.paid.map(r=>[...r]),
    rptCounts: data.rptCounts.map(r=>[...r]),
    clsCounts: data.clsCounts.map(r=>[...r]),
    ultLoss: [...data.ultLoss],
    ultCt: [...data.ultCt],
    lrs: [...(data.lrs||[])]
  };
  
  if(caseStr) {
    const factor = 1 + caseStrDeg * 0.5;
    for(let i=0;i<N;i++) {
      const avail = N - i;
      for(let j=0;j<avail;j++) {
        const diag = i + j;
        if(diag >= N-3) {
          const caseOS = d.incurred[i][j] - d.paid[i][j];
          const newCase = Math.round(caseOS * factor);
          d.incurred[i][j] = d.paid[i][j] + newCase;
        }
      }
    }
  }
  
  if(paySpd) {
    const factor = 1 + paySpdDeg * 0.3;
    for(let i=0;i<N;i++) {
      const avail = N - i;
      for(let j=0;j<avail;j++) {
        const diag = i + j;
        if(diag >= N-3 && j < avail-1) {
          const inc = d.incurred[i][j];
          d.paid[i][j] = Math.min(Math.round(d.paid[i][j] * factor), inc);
          const rptOpen = d.rptCounts[i][j] - d.clsCounts[i][j];
          const extra = Math.round(rptOpen * 0.1 * paySpdDeg);
          d.clsCounts[i][j] = Math.min(d.clsCounts[i][j] + extra, d.rptCounts[i][j]);
        }
      }
    }
  }
  return d;
}

function calcATAs(tri) {
  const atas = Array.from({length:N}, ()=>Array(N-1).fill(null));
  for(let i=0;i<N;i++) {
    const avail = N - i;
    for(let j=0;j<avail-1;j++) {
      if(tri[i][j] && tri[i][j+1]) {
        atas[i][j] = tri[i][j+1] / tri[i][j];
      }
    }
  }
  return atas;
}

function selectLDFs(tri, atas, method) {
  const selected = Array(N-1).fill(1);
  for(let j=0;j<N-1;j++) {
    const pairs = [];
    for(let i=0;i<N;i++) {
      if(atas[i][j] !== null && tri[i][j] !== null) {
        pairs.push({ata: atas[i][j], w: tri[i][j], i});
      }
    }
    if(!pairs.length) { selected[j]=1; continue; }
    
    if(method === 'all_vw') {
      const num = pairs.reduce((s,p)=>s+p.ata*p.w, 0);
      const den = pairs.reduce((s,p)=>s+p.w, 0);
      selected[j] = den ? num/den : 1;
    } else if(method === 'latest3') {
      const latest = pairs.slice(-3);
      const num = latest.reduce((s,p)=>s+p.ata*p.w, 0);
      const den = latest.reduce((s,p)=>s+p.w, 0);
      selected[j] = den ? num/den : 1;
    } else if(method === 'latest5') {
      const latest = pairs.slice(-5);
      const num = latest.reduce((s,p)=>s+p.ata*p.w, 0);
      const den = latest.reduce((s,p)=>s+p.w, 0);
      selected[j] = den ? num/den : 1;
    } else if(method === 'medial') {
      if(pairs.length <= 2) {
        selected[j] = pairs.reduce((s,p)=>s+p.ata,0)/pairs.length;
      } else {
        const sorted = [...pairs].sort((a,b)=>a.ata-b.ata);
        const mid = sorted.slice(1,-1);
        selected[j] = mid.reduce((s,p)=>s+p.ata,0)/mid.length;
      }
    }
  }
  return selected;
}

function cumCDFs(ldfs, tail=1.0) {
  const cdfs = Array(N).fill(1);
  cdfs[N-1] = tail;
  for(let j=N-2;j>=0;j--) {
    cdfs[j] = (j < ldfs.length ? ldfs[j] : 1) * cdfs[j+1];
  }
  return cdfs;
}

function chainLadder(tri, cdfs) {
  return YEARS.map((_,i) => {
    const avail = N - i - 1;
    const latest = tri[i][avail];
    return latest !== null ? Math.round(latest * cdfs[avail]) : null;
  });
}

function elrMethod(prem, elr) {
  return prem.map(p => Math.round(p * elr));
}

function bfMethod(tri, prem, elr, cdfs) {
  return YEARS.map((_,i) => {
    const avail = N - i - 1;
    const latest = tri[i][avail];
    const pctRptd = 1 / cdfs[avail];
    const expUnrptd = prem[i] * elr * (1 - pctRptd);
    return Math.round(latest + expUnrptd);
  });
}

function capeCodMethod(tri, prem, cdfs) {
  let sumRptd = 0, sumUsedUp = 0;
  for(let i=0;i<N;i++) {
    const avail = N - i - 1;
    const latest = tri[i][avail];
    const pctRptd = 1 / cdfs[avail];
    const usedUp = prem[i] * pctRptd;
    sumRptd += latest;
    sumUsedUp += usedUp;
  }
  const ccELR = sumUsedUp > 0 ? sumRptd / sumUsedUp : 0;
  const ults = YEARS.map((_,i) => {
    const avail = N - i - 1;
    const latest = tri[i][avail];
    const pctRptd = 1 / cdfs[avail];
    const expUnrptd = prem[i] * ccELR * (1 - pctRptd);
    return Math.round(latest + expUnrptd);
  });
  return { ults, elr: ccELR };
}

function freqSevMethod(rptCounts, clsCounts, incurred, paid, prem) {
  const ctATAs = calcATAs(rptCounts);
  const ctLDFs = selectLDFs(rptCounts, ctATAs, 'all_vw');
  const ctCDFs = cumCDFs(ctLDFs);
  const ultCounts = YEARS.map((_,i) => {
    const avail = N - i - 1;
    const latest = rptCounts[i][avail];
    return latest !== null ? Math.round(latest * ctCDFs[avail]) : null;
  });
  
  const sevTri = Array.from({length:N}, (_,i) => {
    return Array.from({length:N}, (_,j) => {
      if(incurred[i][j] !== null && rptCounts[i][j] !== null && rptCounts[i][j] > 0) {
        return incurred[i][j] / rptCounts[i][j];
      }
      return null;
    });
  });
  const sevATAs = calcATAs(sevTri);
  const sevLDFs = selectLDFs(sevTri, sevATAs, 'all_vw');
  const sevCDFs = cumCDFs(sevLDFs);
  const ultSev = YEARS.map((_,i) => {
    const avail = N - i - 1;
    const latest = sevTri[i][avail];
    return latest !== null ? Math.round(latest * sevCDFs[avail]) : null;
  });
  
  const ults = YEARS.map((_,i) => {
    if(ultCounts[i] && ultSev[i]) return Math.round(ultCounts[i] * ultSev[i]);
    return null;
  });
  
  return { ults, ultCounts, ultSev, ctCDFs, sevCDFs, sevTri };
}

const fmt = (v, dec=0) => {
  if(v === null || v === undefined) return '';
  if(typeof v === 'number') {
    if(Math.abs(v) >= 1e6) return (v/1e6).toFixed(dec||1) + 'M';
    if(Math.abs(v) >= 1e3) return (v/1e3).toFixed(dec||0) + 'K';
    return v.toFixed(dec);
  }
  return String(v);
};

const fmtN = (v) => {
  if(v===null||v===undefined) return '';
  return v.toLocaleString();
};

const fmtR = (v, dec=3) => {
  if(v===null||v===undefined) return '';
  return v.toFixed(dec);
};

const fmtPct = (v) => {
  if(v===null||v===undefined) return '';
  return (v*100).toFixed(1)+'%';
};

const colors = {
  bg: '#0f172a', bgCard: '#1e293b', bgLight: '#334155', 
  border: '#475569', text: '#e2e8f0', textDim: '#94a3b8', textBright: '#f8fafc',
  accent: '#3b82f6', accent2: '#10b981', accent3: '#f59e0b', accent4: '#ef4444',
  accent5: '#8b5cf6', accent6: '#ec4899',
  highlight: 'rgba(59,130,246,0.15)', highlightStrong: 'rgba(245,158,11,0.2)',
};

const methodColors = {
  'Paid CL':'#3b82f6', 'Incurred CL':'#10b981', 'BF Paid':'#8b5cf6',
  'BF Incurred':'#ec4899', 'ELR':'#f59e0b', 'Cape Cod':'#ef4444', 'Freq/Sev':'#06b6d4'
};

function TriTable({ headers, rows, highlightDiags, cellFmt, title, compact }) {
  return (
    <div style={{marginBottom:12}}>
      {title && <div style={{color:colors.textDim,fontSize:12,marginBottom:4,fontWeight:600}}>{title}</div>}
      <div style={{overflowX:'auto'}}>
        <table style={{borderCollapse:'collapse',width:'100%',fontSize:compact?11:12}}>
          <thead>
            <tr>
              {headers.map((h,i)=>(
                <th key={i} style={{padding:compact?'3px 6px':'4px 8px',background:colors.bgLight,color:colors.textBright,
                  borderBottom:`1px solid ${colors.border}`,textAlign:i===0?'left':'right',whiteSpace:'nowrap',
                  fontWeight:600,position:i===0?'sticky':'static',left:0,zIndex:i===0?1:0}}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row,ri)=>(
              <tr key={ri}>
                {row.map((cell,ci)=>{
                  const isDiag = highlightDiags && ci > 0 && (ri + ci - 1) >= N - 3;
                  return (
                    <td key={ci} style={{padding:compact?'2px 6px':'3px 8px',
                      borderBottom:`1px solid ${colors.bg}`,textAlign:ci===0?'left':'right',
                      color: cell===''||cell===null ? colors.bgLight : colors.text,
                      background: isDiag ? colors.highlightStrong : (ri%2===0 ? colors.bgCard : colors.bg),
                      whiteSpace:'nowrap',fontFamily:'monospace',fontSize:compact?10:11,
                      position:ci===0?'sticky':'static',left:0,zIndex:ci===0?1:0,
                      fontWeight:ci===0?600:400
                    }}>{cell===null?'':cell}</td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Insight({ show, children }) {
  if(!show) return null;
  return (
    <div style={{margin:'8px 0',padding:'8px 12px',background:'rgba(59,130,246,0.1)',
      borderLeft:`3px solid ${colors.accent}`,borderRadius:4,fontSize:12,color:colors.text,lineHeight:1.5}}>
      <span style={{fontWeight:700,color:colors.accent}}>Insight: </span>{children}
    </div>
  );
}

export default function ReservingSimulator() {
  const [lob, setLob] = useState('motor_od');
  const [dataSeed, setDataSeed] = useState(42);
  const [caseStr, setCaseStr] = useState(false);
  const [caseStrDeg, setCaseStrDeg] = useState(0.5);
  const [paySpd, setPaySpd] = useState(false);
  const [paySpdDeg, setPaySpdDeg] = useState(0.5);
  const [tab, setTab] = useState(0);
  const [triType, setTriType] = useState('incurred');
  const [diagType, setDiagType] = useState('paid_to_inc');
  const [ldfMethod, setLdfMethod] = useState('all_vw');
  const [manualLDFs, setManualLDFs] = useState({});
  const [manualPaidLDFs, setManualPaidLDFs] = useState({});
  const [tailFactor, setTailFactor] = useState(1.0);
  const [paidTailFactor, setPaidTailFactor] = useState(1.0);
  const [elr, setElr] = useState(0);
  const [elrInit, setElrInit] = useState(false);

  const baseData = useMemo(() => generateData(LOBS[lob], dataSeed), [lob, dataSeed]);
  const data = useMemo(() => applyScenarios(baseData, caseStr, caseStrDeg, paySpd, paySpdDeg),
    [baseData, caseStr, caseStrDeg, paySpd, paySpdDeg]);

  const defaultELR = useMemo(() => {
    // Use the LOB base rate as the a priori — not the realized experience
    // This creates natural tension between BF/ELR methods and CL
    return LOBS[lob].baseLR;
  }, [lob]);

  if(!elrInit || elr === 0) {
    if(defaultELR > 0 && !elrInit) {
      setTimeout(() => { setElr(Math.round(defaultELR*100)/100); setElrInit(true); }, 0);
    }
  }

  const incATAs = useMemo(() => calcATAs(data.incurred), [data.incurred]);
  const paidATAs = useMemo(() => calcATAs(data.paid), [data.paid]);
  
  const autoIncLDFs = useMemo(() => selectLDFs(data.incurred, incATAs, ldfMethod), [data.incurred, incATAs, ldfMethod]);
  const autoPaidLDFs = useMemo(() => selectLDFs(data.paid, paidATAs, ldfMethod), [data.paid, paidATAs, ldfMethod]);
  
  const incLDFs = useMemo(() => autoIncLDFs.map((v,i) => manualLDFs[i] !== undefined ? manualLDFs[i] : v), [autoIncLDFs, manualLDFs]);
  const paidLDFs = useMemo(() => autoPaidLDFs.map((v,i) => manualPaidLDFs[i] !== undefined ? manualPaidLDFs[i] : v), [autoPaidLDFs, manualPaidLDFs]);
  
  const incCDFs = useMemo(() => cumCDFs(incLDFs, tailFactor), [incLDFs, tailFactor]);
  const paidCDFs = useMemo(() => cumCDFs(paidLDFs, paidTailFactor), [paidLDFs, paidTailFactor]);
  
  const paidCL = useMemo(() => chainLadder(data.paid, paidCDFs), [data.paid, paidCDFs]);
  const incCL = useMemo(() => chainLadder(data.incurred, incCDFs), [data.incurred, incCDFs]);
  const elrUlt = useMemo(() => elrMethod(data.premium, elr||defaultELR), [data.premium, elr, defaultELR]);
  const bfPaid = useMemo(() => bfMethod(data.paid, data.premium, elr||defaultELR, paidCDFs), [data.paid, data.premium, elr, defaultELR, paidCDFs]);
  const bfInc = useMemo(() => bfMethod(data.incurred, data.premium, elr||defaultELR, incCDFs), [data.incurred, data.premium, elr, defaultELR, incCDFs]);
  const cc = useMemo(() => capeCodMethod(data.incurred, data.premium, incCDFs), [data.incurred, data.premium, incCDFs]);
  const fs = useMemo(() => freqSevMethod(data.rptCounts, data.clsCounts, data.incurred, data.paid, data.premium), [data]);

  const handleLobChange = (newLob) => {
    setLob(newLob);
    setManualLDFs({});
    setManualPaidLDFs({});
    setElrInit(false);
    setElr(0);
    setUserSelections(null);
  };

  const regenerateData = () => {
    const newSeed = Math.floor(Math.random() * 999999) + 1;
    setDataSeed(newSeed);
    setManualLDFs({});
    setManualPaidLDFs({});
    setElrInit(false);
    setElr(0);
    setUserSelections(null);
  };

  const tabs = ['Triangles','LDF Selection','Methods','Diagnostics','Comparison','Selection'];

  const renderTriangles = () => {
    const triTypes = [
      {key:'incurred',label:'Incurred Claims'},{key:'paid',label:'Paid Claims'},
      {key:'rptCounts',label:'Reported Counts'},{key:'clsCounts',label:'Closed Counts'}
    ];
    const tri = data[triType];
    const headers = [triType==='rptCounts'||triType==='clsCounts'?'AY':'AY', ...DEV.map(d=>d+'mo')];
    const rows = YEARS.map((y,i) => [
      y, ...DEV.map((_,j) => tri[i][j] !== null ? fmtN(tri[i][j]) : '')
    ]);
    
    const atas = calcATAs(tri);
    const ataHeaders = ['AY', ...DEV.slice(0,-1).map((d,i)=>`${d}-${DEV[i+1]}`)];
    const ataRows = YEARS.map((y,i) => [
      y, ...Array.from({length:N-1}, (_,j) => atas[i][j] !== null ? fmtR(atas[i][j]) : '')
    ]);

    return (
      <div>
        <div style={{display:'flex',gap:4,marginBottom:12,flexWrap:'wrap'}}>
          {triTypes.map(t=>(
            <button key={t.key} onClick={()=>setTriType(t.key)}
              style={{padding:'4px 12px',borderRadius:4,border:'none',cursor:'pointer',fontSize:12,fontWeight:600,
                background:triType===t.key?colors.accent:colors.bgLight, color:colors.textBright}}>
              {t.label}
            </button>
          ))}
        </div>
        <TriTable headers={headers} rows={rows} highlightDiags={caseStr||paySpd}
          title={`Cumulative ${triTypes.find(t=>t.key===triType)?.label} Triangle`} />
        <TriTable headers={ataHeaders} rows={ataRows} title="Age-to-Age Factors" compact />
      </div>
    );
  };

  const renderLDFSelection = () => {
    const methods = [{k:'all_vw',l:'All-Year Volume Wtd'},{k:'latest3',l:'Latest 3-Year'},{k:'latest5',l:'Latest 5-Year'},{k:'medial',l:'Medial (Excl Hi/Lo)'}];
    
    const renderLDFPanel = (label, autoLDFs, manLDFs, setManLDFs, cdfs, tailF, setTailF) => {
      const headers = ['','...', ...DEV.slice(0,-1).map((d,i)=>`${d}-${DEV[i+1]}`), 'Tail'];
      const selRow = ['Selected LDF','', ...autoLDFs.map((v,i)=>{
        const isOverride = manLDFs[i] !== undefined;
        return (
          <input key={i} type="number" step="0.001" value={manLDFs[i] !== undefined ? manLDFs[i] : v.toFixed(4)}
            onChange={e=>{
              const val = parseFloat(e.target.value);
              if(!isNaN(val)) setManLDFs(prev=>({...prev,[i]:val}));
            }}
            onDoubleClick={()=>setManLDFs(prev=>{const n={...prev};delete n[i];return n;})}
            style={{width:70,padding:'2px 4px',background:isOverride?colors.highlightStrong:colors.bgLight,
              border:`1px solid ${isOverride?colors.accent3:colors.border}`,borderRadius:3,
              color:colors.textBright,textAlign:'right',fontSize:11,fontFamily:'monospace'}} />
        );
      }),
        <input key="tail" type="number" step="0.001" value={tailF}
          onChange={e=>{const v=parseFloat(e.target.value);if(!isNaN(v))setTailF(v);}}
          style={{width:60,padding:'2px 4px',background:colors.bgLight,border:`1px solid ${colors.border}`,
            borderRadius:3,color:colors.textBright,textAlign:'right',fontSize:11,fontFamily:'monospace'}} />
      ];
      const cdfRow = ['Cumulative CDF','', ...cdfs.slice(0,-1).map(c=>fmtR(c,4)), fmtR(cdfs[N-1],4)];
      const pctRow = ['% Developed','', ...cdfs.slice(0,-1).map(c=>fmtPct(1/c)), fmtPct(1/cdfs[N-1])];
      
      return (
        <div style={{marginBottom:16}}>
          <div style={{fontWeight:700,color:colors.textBright,fontSize:13,marginBottom:6}}>{label}</div>
          <div style={{overflowX:'auto'}}>
            <table style={{borderCollapse:'collapse',fontSize:11}}>
              <thead>
                <tr>{headers.map((h,i)=>(
                  <th key={i} style={{padding:'3px 6px',background:colors.bgLight,color:colors.textDim,
                    borderBottom:`1px solid ${colors.border}`,textAlign:i<2?'left':'right',whiteSpace:'nowrap',fontSize:10}}>{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                <tr>{selRow.map((c,i)=>(
                  <td key={i} style={{padding:'3px 6px',background:colors.bgCard,borderBottom:`1px solid ${colors.bg}`,
                    textAlign:i<2?'left':'right',color:colors.text,fontWeight:i===0?600:400,fontSize:11}}>{c}</td>
                ))}</tr>
                <tr>{cdfRow.map((c,i)=>(
                  <td key={i} style={{padding:'3px 6px',background:colors.bg,borderBottom:`1px solid ${colors.bg}`,
                    textAlign:i<2?'left':'right',color:colors.textDim,fontFamily:'monospace',fontSize:10,fontWeight:i===0?600:400}}>{c}</td>
                ))}</tr>
                <tr>{pctRow.map((c,i)=>(
                  <td key={i} style={{padding:'3px 6px',background:colors.bgCard,textAlign:i<2?'left':'right',
                    color:colors.accent2,fontFamily:'monospace',fontSize:10,fontWeight:i===0?600:400}}>{c}</td>
                ))}</tr>
              </tbody>
            </table>
          </div>
          <div style={{fontSize:10,color:colors.textDim,marginTop:4,fontStyle:'italic'}}>
            Double-click any LDF field to reset to auto-calculated value. Yellow highlight = manual override.
          </div>
        </div>
      );
    };

    return (
      <div>
        <div style={{marginBottom:12}}>
          <span style={{color:colors.textDim,fontSize:12,marginRight:8}}>Selection Method:</span>
          <select value={ldfMethod} onChange={e=>setLdfMethod(e.target.value)}
            style={{padding:'4px 8px',background:colors.bgLight,color:colors.textBright,border:`1px solid ${colors.border}`,
              borderRadius:4,fontSize:12}}>
            {methods.map(m=><option key={m.k} value={m.k}>{m.l}</option>)}
          </select>
        </div>
        {renderLDFPanel('Incurred LDFs', autoIncLDFs, manualLDFs, setManualLDFs, incCDFs, tailFactor, setTailFactor)}
        {renderLDFPanel('Paid LDFs', autoPaidLDFs, manualPaidLDFs, setManualPaidLDFs, paidCDFs, paidTailFactor, setPaidTailFactor)}
      </div>
    );
  };

  const renderMethods = () => {
    const activeELR = elr || defaultELR;
    const allMethods = {
      'Paid CL': paidCL, 'Incurred CL': incCL, 'ELR': elrUlt,
      'BF Paid': bfPaid, 'BF Incurred': bfInc, 'Cape Cod': cc.ults, 'Freq/Sev': fs.ults
    };
    
    const headers = ['AY','Premium','Latest Inc','Latest Paid',...Object.keys(allMethods)];
    const rows = YEARS.map((y,i) => {
      const availInc = N - i - 1;
      const latestInc = data.incurred[i][availInc];
      const latestPaid = data.paid[i][availInc];
      return [y, fmtN(data.premium[i]), fmtN(latestInc), fmtN(latestPaid),
        ...Object.values(allMethods).map(m => fmtN(m[i]))];
    });
    const totals = ['Total', fmtN(data.premium.reduce((s,v)=>s+v,0)), '', '',
      ...Object.values(allMethods).map(m => fmtN(m.reduce((s,v)=>s+(v||0),0)))];
    
    // IBNR table
    const ibnrHeaders = ['AY',...Object.keys(allMethods)];
    const ibnrRows = YEARS.map((y,i) => {
      const availInc = N - i - 1;
      const latestInc = data.incurred[i][availInc];
      return [y, ...Object.values(allMethods).map(m => {
        const ibnr = (m[i]||0) - latestInc;
        return fmtN(Math.round(ibnr));
      })];
    });

    const maxByAY = YEARS.map((_,i) => Math.max(...Object.values(allMethods).map(m=>m[i]||0)));
    const minByAY = YEARS.map((_,i) => Math.min(...Object.values(allMethods).filter(m=>m[i]).map(m=>m[i])));
    const spread = maxByAY.map((mx,i)=> mx > 0 ? ((mx - minByAY[i])/minByAY[i]*100).toFixed(1)+'%' : '');

    const incCLTot = incCL.reduce((s,v)=>s+(v||0),0);
    const paidCLTot = paidCL.reduce((s,v)=>s+(v||0),0);
    const bfIncTot = bfInc.reduce((s,v)=>s+(v||0),0);
    const divergePaidInc = Math.abs(incCLTot - paidCLTot) / Math.min(incCLTot, paidCLTot) > 0.08;
    const bfVsCL = Math.abs(bfIncTot - incCLTot) / incCLTot > 0.05;
    const ccVsElr = Math.abs(cc.elr - activeELR) > 0.05;

    return (
      <div>
        <div style={{display:'flex',gap:16,marginBottom:12,alignItems:'center',flexWrap:'wrap'}}>
          <div>
            <span style={{color:colors.textDim,fontSize:12}}>A Priori ELR: </span>
            <input type="range" min={30} max={100} value={Math.round((elr||defaultELR)*100)}
              onChange={e=>setElr(parseInt(e.target.value)/100)}
              style={{width:120,verticalAlign:'middle'}} />
            <span style={{color:colors.accent3,fontWeight:700,fontSize:13,marginLeft:4}}>
              {((elr||defaultELR)*100).toFixed(0)}%
            </span>
          </div>
          <div style={{fontSize:11,color:colors.textDim}}>
            Cape Cod derived ELR: <span style={{color:colors.accent4,fontWeight:700}}>{(cc.elr*100).toFixed(1)}%</span>
          </div>
        </div>
        
        <div style={{fontSize:12,fontWeight:700,color:colors.textBright,marginBottom:4}}>Ultimate Claims by Method</div>
        <div style={{overflowX:'auto',marginBottom:8}}>
          <table style={{borderCollapse:'collapse',width:'100%',fontSize:11}}>
            <thead>
              <tr>{headers.map((h,i)=>(
                <th key={i} style={{padding:'3px 6px',background:colors.bgLight,color:i>=4?methodColors[Object.keys(allMethods)[i-4]]||colors.textBright:colors.textBright,
                  borderBottom:`1px solid ${colors.border}`,textAlign:i===0?'left':'right',whiteSpace:'nowrap',fontSize:10,fontWeight:600}}>{h}</th>
              ))}</tr>
            </thead>
            <tbody>
              {rows.map((row,ri)=>(
                <tr key={ri}>{row.map((c,ci)=>(
                  <td key={ci} style={{padding:'2px 6px',borderBottom:`1px solid ${colors.bg}`,
                    textAlign:ci===0?'left':'right',color:colors.text,fontFamily:'monospace',fontSize:10,
                    background:ri%2===0?colors.bgCard:colors.bg,fontWeight:ci===0?600:400}}>{c}</td>
                ))}</tr>
              ))}
              <tr style={{fontWeight:700}}>{totals.map((c,ci)=>(
                <td key={ci} style={{padding:'3px 6px',borderTop:`2px solid ${colors.accent}`,
                  textAlign:ci===0?'left':'right',color:colors.textBright,fontFamily:'monospace',fontSize:11,
                  background:colors.bgLight}}>{c}</td>
              ))}</tr>
            </tbody>
          </table>
        </div>

        <Insight show={divergePaidInc}>
          Paid CL and Incurred CL are diverging significantly. This often signals a change in case reserve adequacy 
          or payment patterns. When case reserves strengthen, incurred CL tends to over-project while paid CL 
          may be more reliable — but watch for payment speed changes too.
        </Insight>
        <Insight show={bfVsCL}>
          BF and Chain Ladder are producing materially different estimates. For immature accident years, BF gives 
          more weight to the a priori expected loss ratio, while CL relies entirely on development patterns. 
          If your development patterns are unstable, BF may be more appropriate.
        </Insight>
        <Insight show={ccVsElr}>
          The Cape Cod derived ELR ({(cc.elr*100).toFixed(1)}%) differs meaningfully from your selected a priori 
          ELR ({((elr||defaultELR)*100).toFixed(0)}%). Cape Cod derives its expected loss ratio from the data itself 
          rather than requiring a judgmental selection — this is its key advantage over standard BF.
        </Insight>
        <Insight show={caseStr}>
          Case reserve strengthening is active. Notice how Incurred CL produces higher ultimates while Paid CL 
          is relatively unaffected. The BF methods are more robust because they anchor immature years to the 
          a priori ELR rather than extrapolating the inflated incurred triangle.
        </Insight>

        <div style={{fontSize:12,fontWeight:700,color:colors.textBright,marginBottom:4,marginTop:12}}>Estimated IBNR by Method</div>
        <div style={{overflowX:'auto'}}>
          <table style={{borderCollapse:'collapse',width:'100%',fontSize:11}}>
            <thead>
              <tr>{ibnrHeaders.map((h,i)=>(
                <th key={i} style={{padding:'3px 6px',background:colors.bgLight,
                  color:i>=1?methodColors[Object.keys(allMethods)[i-1]]||colors.textBright:colors.textBright,
                  borderBottom:`1px solid ${colors.border}`,textAlign:i===0?'left':'right',whiteSpace:'nowrap',fontSize:10}}>{h}</th>
              ))}</tr>
            </thead>
            <tbody>
              {ibnrRows.map((row,ri)=>(
                <tr key={ri}>{row.map((c,ci)=>(
                  <td key={ci} style={{padding:'2px 6px',borderBottom:`1px solid ${colors.bg}`,
                    textAlign:ci===0?'left':'right',color:colors.text,fontFamily:'monospace',fontSize:10,
                    background:ri%2===0?colors.bgCard:colors.bg}}>{c}</td>
                ))}</tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{fontSize:12,fontWeight:700,color:colors.textBright,marginBottom:4,marginTop:12}}>Method Spread by AY</div>
        <div style={{overflowX:'auto'}}>
          <table style={{borderCollapse:'collapse',fontSize:11}}>
            <thead>
              <tr>{['AY','Min','Max','Spread'].map((h,i)=>(
                <th key={i} style={{padding:'3px 8px',background:colors.bgLight,color:colors.textBright,
                  borderBottom:`1px solid ${colors.border}`,textAlign:i===0?'left':'right',fontSize:10}}>{h}</th>
              ))}</tr>
            </thead>
            <tbody>
              {YEARS.map((y,i)=>(
                <tr key={i}>
                  <td style={{padding:'2px 8px',color:colors.text,fontWeight:600,background:i%2===0?colors.bgCard:colors.bg}}>{y}</td>
                  <td style={{padding:'2px 8px',textAlign:'right',fontFamily:'monospace',fontSize:10,color:colors.text,background:i%2===0?colors.bgCard:colors.bg}}>{fmtN(Math.round(minByAY[i]))}</td>
                  <td style={{padding:'2px 8px',textAlign:'right',fontFamily:'monospace',fontSize:10,color:colors.text,background:i%2===0?colors.bgCard:colors.bg}}>{fmtN(Math.round(maxByAY[i]))}</td>
                  <td style={{padding:'2px 8px',textAlign:'right',fontFamily:'monospace',fontSize:10,
                    color: parseFloat(spread[i]) > 15 ? colors.accent4 : parseFloat(spread[i]) > 8 ? colors.accent3 : colors.accent2,
                    fontWeight:700,background:i%2===0?colors.bgCard:colors.bg}}>{spread[i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderDiagnostics = () => {
    const diagTypes = [
      {k:'paid_to_inc',l:'Paid / Incurred Ratio'},
      {k:'closed_to_rpt',l:'Closed / Reported Count Ratio'},
      {k:'avg_reported',l:'Average Reported Claim'},
      {k:'avg_paid',l:'Average Paid Claim'},
      {k:'avg_case_os',l:'Average Case Outstanding'},
      {k:'paid_to_prem',l:'Paid / Earned Premium'}
    ];
    
    const computeDiag = (key) => {
      const tri = Array.from({length:N}, ()=>Array(N).fill(null));
      for(let i=0;i<N;i++) {
        const avail = N - i;
        for(let j=0;j<avail;j++) {
          switch(key) {
            case 'paid_to_inc':
              if(data.incurred[i][j]) tri[i][j] = data.paid[i][j] / data.incurred[i][j];
              break;
            case 'closed_to_rpt':
              if(data.rptCounts[i][j]) tri[i][j] = data.clsCounts[i][j] / data.rptCounts[i][j];
              break;
            case 'avg_reported':
              if(data.rptCounts[i][j]) tri[i][j] = data.incurred[i][j] / data.rptCounts[i][j];
              break;
            case 'avg_paid':
              if(data.clsCounts[i][j]) tri[i][j] = data.paid[i][j] / data.clsCounts[i][j];
              break;
            case 'avg_case_os': {
              const openCt = (data.rptCounts[i][j]||0) - (data.clsCounts[i][j]||0);
              const caseOS = (data.incurred[i][j]||0) - (data.paid[i][j]||0);
              tri[i][j] = openCt > 0 ? caseOS / openCt : null;
              break;
            }
            case 'paid_to_prem':
              tri[i][j] = data.paid[i][j] / data.premium[i];
              break;
          }
        }
      }
      return tri;
    };
    
    const diagTri = computeDiag(diagType);
    const isRatio = ['paid_to_inc','closed_to_rpt','paid_to_prem'].includes(diagType);
    const isCurrency = ['avg_reported','avg_paid','avg_case_os'].includes(diagType);
    
    const allVals = diagTri.flat().filter(v=>v!==null);
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    
    const cellColor = (v) => {
      if(v===null) return 'transparent';
      const pct = maxV !== minV ? (v - minV) / (maxV - minV) : 0.5;
      const r = Math.round(59 + pct * 180);
      const g = Math.round(130 - pct * 50);
      const b = Math.round(246 - pct * 200);
      return `rgba(${r},${g},${b},0.25)`;
    };
    
    const headers = ['AY', ...DEV.map(d=>d+'mo')];
    const rows = YEARS.map((y,i) => [y, ...DEV.map((_,j) => diagTri[i][j])]);

    const descriptions = {
      paid_to_inc: "Tests case outstanding adequacy and settlement pattern changes. An increasing trend down the column may indicate strengthening case reserves or slower payments.",
      closed_to_rpt: "Detects changes in claims settlement speed. Higher values at recent diagonals suggest claims are being closed faster — but watch for shifts in the mix of claims being settled.",
      avg_reported: "Frequently used to detect changes in case outstanding adequacy. Changes beyond inflation down the columns warrant investigation.",
      avg_paid: "Detects severity trends in settled claims. A mismatch exists since the numerator includes partial payments but the denominator is only final settlements.",
      avg_case_os: "The most important diagnostic for case reserve strength (per Friedland). Increasing values down the column suggest reserve strengthening; decreasing suggests weakening.",
      paid_to_prem: "Detects payment speed-up or underwriting deterioration. Increasing values along recent diagonals vs. prior years suggests accelerated payments."
    };

    return (
      <div>
        <div style={{display:'flex',gap:4,marginBottom:8,flexWrap:'wrap'}}>
          {diagTypes.map(t=>(
            <button key={t.k} onClick={()=>setDiagType(t.k)}
              style={{padding:'4px 10px',borderRadius:4,border:'none',cursor:'pointer',fontSize:11,fontWeight:600,
                background:diagType===t.k?colors.accent:colors.bgLight,color:colors.textBright}}>
              {t.l}
            </button>
          ))}
        </div>
        <div style={{fontSize:11,color:colors.textDim,marginBottom:8,lineHeight:1.4,fontStyle:'italic'}}>
          {descriptions[diagType]}
        </div>
        <div style={{overflowX:'auto'}}>
          <table style={{borderCollapse:'collapse',fontSize:11}}>
            <thead>
              <tr>{headers.map((h,i)=>(
                <th key={i} style={{padding:'3px 8px',background:colors.bgLight,color:colors.textBright,
                  borderBottom:`1px solid ${colors.border}`,textAlign:i===0?'left':'right',whiteSpace:'nowrap',fontSize:10}}>{h}</th>
              ))}</tr>
            </thead>
            <tbody>
              {rows.map((row,ri)=>(
                <tr key={ri}>{row.map((c,ci)=>{
                  const val = ci > 0 ? c : null;
                  return (
                    <td key={ci} style={{padding:'3px 8px',borderBottom:`1px solid ${colors.bg}`,
                      textAlign:ci===0?'left':'right',fontFamily:ci>0?'monospace':'inherit',fontSize:10,
                      color:val===null?(ci===0?colors.text:colors.bgLight):colors.textBright,
                      background:ci===0?(ri%2===0?colors.bgCard:colors.bg):cellColor(val),
                      fontWeight:ci===0?600:400}}>
                      {ci===0 ? c : val !== null ? (isCurrency ? fmtN(Math.round(val)) : val.toFixed(3)) : ''}
                    </td>
                  );
                })}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{marginTop:4,fontSize:10,color:colors.textDim}}>
          Cells shaded by relative magnitude (blue=low, warm=high) to highlight patterns across the triangle.
        </div>
        
        <Insight show={caseStr && diagType === 'avg_case_os'}>
          With case reserve strengthening active, look at the latest diagonals — average case outstanding 
          values should be visibly higher than prior years at the same maturity. This is exactly the signal 
          that makes incurred chain ladder unreliable under these conditions.
        </Insight>
        <Insight show={paySpd && diagType === 'closed_to_rpt'}>
          Payment speed-up is active. The closed-to-reported ratio on recent diagonals should be higher 
          than historical values. Faster settlement changes the mix of open vs. closed claims, which can 
          distort both paid and incurred development patterns.
        </Insight>
        <Insight show={paySpd && diagType === 'paid_to_prem'}>
          With payment speed-up active, the paid-to-premium ratios at early maturities on recent diagonals 
          should be elevated compared to prior years — a classic signal of accelerated settlement.
        </Insight>
      </div>
    );
  };

  const renderComparison = () => {
    const allMethods = {
      'Paid CL': paidCL, 'Incurred CL': incCL, 'ELR': elrUlt,
      'BF Paid': bfPaid, 'BF Incurred': bfInc, 'Cape Cod': cc.ults, 'Freq/Sev': fs.ults
    };
    
    const chartData = YEARS.map((y,i) => {
      const point = { name: String(y) };
      Object.entries(allMethods).forEach(([k,v]) => {
        point[k] = v[i] ? Math.round(v[i]/1000) : 0;
      });
      return point;
    });

    const totals = Object.entries(allMethods).map(([k,v]) => ({
      name: k, value: Math.round(v.reduce((s,x)=>s+(x||0),0)/1e6), 
      color: methodColors[k]
    }));
    const totalChartData = totals.map(t=>({name:t.name, 'Ultimate (M)': t.value}));

    return (
      <div>
        <div style={{fontSize:12,fontWeight:700,color:colors.textBright,marginBottom:8}}>
          Ultimate Claims by Accident Year — All Methods (thousands)
        </div>
        <div style={{height:320,marginBottom:24}}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{top:5,right:10,left:10,bottom:5}}>
              <CartesianGrid strokeDasharray="3 3" stroke={colors.border} />
              <XAxis dataKey="name" stroke={colors.textDim} fontSize={10} />
              <YAxis stroke={colors.textDim} fontSize={10} tickFormatter={v=>v>=1000?(v/1000).toFixed(0)+'M':v+'K'} />
              <Tooltip contentStyle={{background:colors.bgCard,border:`1px solid ${colors.border}`,fontSize:11,color:colors.text}}
                formatter={(v)=>[v.toLocaleString()+'K']} />
              <Legend wrapperStyle={{fontSize:10}} />
              {Object.keys(allMethods).map(k=>(
                <Bar key={k} dataKey={k} fill={methodColors[k]} opacity={0.85} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div style={{fontSize:12,fontWeight:700,color:colors.textBright,marginBottom:8}}>
          Total Ultimate Claims by Method (millions)
        </div>
        <div style={{height:200}}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={totalChartData} layout="vertical" margin={{top:5,right:20,left:80,bottom:5}}>
              <CartesianGrid strokeDasharray="3 3" stroke={colors.border} />
              <XAxis type="number" stroke={colors.textDim} fontSize={10} />
              <YAxis type="category" dataKey="name" stroke={colors.textDim} fontSize={10} width={80} />
              <Tooltip contentStyle={{background:colors.bgCard,border:`1px solid ${colors.border}`,fontSize:11,color:colors.text}}
                formatter={(v)=>[v+'M']} />
              <Bar dataKey="Ultimate (M)" fill={colors.accent}>
                {totalChartData.map((entry, i) => (
                  <rect key={i} fill={totals[i].color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <Insight show={true}>
          Methods that rely heavily on development patterns (Chain Ladder) will diverge most from 
          a priori methods (ELR, BF) for the most recent, least-developed accident years. 
          The spread between methods is your measure of estimation uncertainty — wider spread 
          means more judgment is required in selecting a final estimate.
        </Insight>
      </div>
    );
  };

  // --- SELECTION TAB ---
  const METHOD_KEYS = ['Paid CL','Incurred CL','BF Paid','BF Incurred','ELR','Cape Cod','Freq/Sev'];
  
  const defaultSelections = useMemo(() => {
    // BF Incurred for immature years (< ~75% developed), Incurred CL for mature years
    return YEARS.map((_,i) => {
      const avail = N - i - 1;
      const pctDev = 1 / incCDFs[avail];
      return pctDev >= 0.75 ? 'Incurred CL' : 'BF Incurred';
    });
  }, [incCDFs]);

  const [userSelections, setUserSelections] = useState(null);
  const selections = userSelections || defaultSelections;

  const handleSelectionChange = (ayIdx, method) => {
    const prev = selections;
    const next = [...prev];
    next[ayIdx] = method;
    setUserSelections(next);
  };

  const resetSelections = () => setUserSelections(null);

  const renderSelection = () => {
    const allMethods = {
      'Paid CL': paidCL, 'Incurred CL': incCL, 'BF Paid': bfPaid,
      'BF Incurred': bfInc, 'ELR': elrUlt, 'Cape Cod': cc.ults, 'Freq/Sev': fs.ults
    };

    const selectedUlts = YEARS.map((_,i) => {
      const key = selections[i];
      return allMethods[key] ? allMethods[key][i] : 0;
    });

    const selectedIBNR = YEARS.map((_,i) => {
      const avail = N - i - 1;
      const latestInc = data.incurred[i][avail];
      return selectedUlts[i] - latestInc;
    });

    const selectedUnpaid = YEARS.map((_,i) => {
      const avail = N - i - 1;
      const latestPaid = data.paid[i][avail];
      return selectedUlts[i] - latestPaid;
    });

    const totalSelectedUlt = selectedUlts.reduce((s,v)=>s+v,0);
    const totalSelectedIBNR = selectedIBNR.reduce((s,v)=>s+v,0);
    const totalSelectedUnpaid = selectedUnpaid.reduce((s,v)=>s+v,0);
    const totalPrem = data.premium.reduce((s,v)=>s+v,0);

    return (
      <div>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10,flexWrap:'wrap',gap:8}}>
          <div>
            <span style={{fontSize:13,fontWeight:700,color:colors.textBright}}>Actuarial Selection Worksheet</span>
            <span style={{fontSize:11,color:colors.textDim,marginLeft:8}}>
              Click any method cell to select it for that accident year
            </span>
          </div>
          <button onClick={resetSelections}
            style={{padding:'4px 12px',borderRadius:4,border:`1px solid ${colors.border}`,cursor:'pointer',
              fontSize:11,background:colors.bgLight,color:colors.textBright,fontWeight:600}}>
            Reset to Defaults
          </button>
        </div>

        {/* Main selection grid */}
        <div style={{overflowX:'auto',marginBottom:16}}>
          <table style={{borderCollapse:'collapse',width:'100%',fontSize:11}}>
            <thead>
              <tr>
                <th style={{padding:'4px 6px',background:colors.bgLight,color:colors.textBright,borderBottom:`2px solid ${colors.border}`,
                  textAlign:'left',fontSize:10,fontWeight:700,position:'sticky',left:0,zIndex:2,minWidth:36}}>AY</th>
                <th style={{padding:'4px 6px',background:colors.bgLight,color:colors.textDim,borderBottom:`2px solid ${colors.border}`,
                  textAlign:'right',fontSize:10,fontWeight:600,whiteSpace:'nowrap'}}>% Dev</th>
                {METHOD_KEYS.map(m=>(
                  <th key={m} style={{padding:'4px 6px',background:colors.bgLight,
                    color:methodColors[m]||colors.textBright,borderBottom:`2px solid ${colors.border}`,
                    textAlign:'right',fontSize:10,fontWeight:700,whiteSpace:'nowrap'}}>{m}</th>
                ))}
                <th style={{padding:'4px 8px',background:'rgba(16,185,129,0.15)',color:colors.accent2,
                  borderBottom:`2px solid ${colors.accent2}`,textAlign:'right',fontSize:10,fontWeight:700,whiteSpace:'nowrap'}}>
                  Selected
                </th>
                <th style={{padding:'4px 8px',background:'rgba(16,185,129,0.15)',color:colors.accent2,
                  borderBottom:`2px solid ${colors.accent2}`,textAlign:'right',fontSize:10,fontWeight:700,whiteSpace:'nowrap'}}>
                  IBNR
                </th>
                <th style={{padding:'4px 8px',background:'rgba(16,185,129,0.15)',color:colors.accent2,
                  borderBottom:`2px solid ${colors.accent2}`,textAlign:'right',fontSize:10,fontWeight:700,whiteSpace:'nowrap'}}>
                  Unpaid
                </th>
              </tr>
            </thead>
            <tbody>
              {YEARS.map((y,i)=>{
                const avail = N - i - 1;
                const pctDev = 1 / incCDFs[avail];
                const isImmature = pctDev < 0.75;
                const sel = selections[i];
                return (
                  <tr key={i} style={{background:i%2===0?colors.bgCard:colors.bg}}>
                    <td style={{padding:'3px 6px',fontWeight:700,color:colors.textBright,fontSize:11,
                      position:'sticky',left:0,zIndex:1,background:i%2===0?colors.bgCard:colors.bg}}>{y}</td>
                    <td style={{padding:'3px 6px',textAlign:'right',fontFamily:'monospace',fontSize:10,
                      color:isImmature?colors.accent3:colors.accent2,fontWeight:600}}>
                      {fmtPct(pctDev)}
                    </td>
                    {METHOD_KEYS.map(m=>{
                      const val = allMethods[m]?.[i];
                      const isSelected = sel === m;
                      return (
                        <td key={m} onClick={()=>handleSelectionChange(i, m)}
                          style={{padding:'3px 6px',textAlign:'right',fontFamily:'monospace',fontSize:10,
                            cursor:'pointer',position:'relative',transition:'all 0.15s',
                            color: isSelected ? colors.textBright : colors.textDim,
                            background: isSelected 
                              ? `linear-gradient(135deg, ${methodColors[m]}33, ${methodColors[m]}22)` 
                              : 'transparent',
                            fontWeight: isSelected ? 700 : 400,
                            border: isSelected ? `2px solid ${methodColors[m]}` : '2px solid transparent',
                            borderRadius: isSelected ? 4 : 0,
                          }}>
                          {val ? fmtN(Math.round(val)) : '—'}
                          {isSelected && <span style={{position:'absolute',top:0,right:2,fontSize:8,color:methodColors[m]}}>✓</span>}
                        </td>
                      );
                    })}
                    <td style={{padding:'3px 8px',textAlign:'right',fontFamily:'monospace',fontSize:11,
                      fontWeight:700,color:colors.accent2,background:'rgba(16,185,129,0.08)',
                      borderLeft:`2px solid ${colors.accent2}`}}>
                      {fmtN(Math.round(selectedUlts[i]))}
                    </td>
                    <td style={{padding:'3px 8px',textAlign:'right',fontFamily:'monospace',fontSize:10,
                      color:selectedIBNR[i]<0?colors.accent4:colors.text,background:'rgba(16,185,129,0.05)'}}>
                      {fmtN(Math.round(selectedIBNR[i]))}
                    </td>
                    <td style={{padding:'3px 8px',textAlign:'right',fontFamily:'monospace',fontSize:10,
                      color:colors.text,background:'rgba(16,185,129,0.05)'}}>
                      {fmtN(Math.round(selectedUnpaid[i]))}
                    </td>
                  </tr>
                );
              })}
              {/* Totals row */}
              <tr style={{background:colors.bgLight}}>
                <td style={{padding:'4px 6px',fontWeight:700,color:colors.textBright,fontSize:11,
                  borderTop:`2px solid ${colors.accent2}`,position:'sticky',left:0,zIndex:1,background:colors.bgLight}}>Total</td>
                <td style={{borderTop:`2px solid ${colors.accent2}`}}></td>
                {METHOD_KEYS.map(m=>{
                  const tot = (allMethods[m]||[]).reduce((s,v)=>s+(v||0),0);
                  return (
                    <td key={m} style={{padding:'4px 6px',textAlign:'right',fontFamily:'monospace',fontSize:10,
                      fontWeight:600,color:colors.textDim,borderTop:`2px solid ${colors.accent2}`}}>
                      {fmtN(Math.round(tot))}
                    </td>
                  );
                })}
                <td style={{padding:'4px 8px',textAlign:'right',fontFamily:'monospace',fontSize:12,
                  fontWeight:700,color:colors.accent2,borderTop:`2px solid ${colors.accent2}`,
                  background:'rgba(16,185,129,0.12)'}}>
                  {fmtN(Math.round(totalSelectedUlt))}
                </td>
                <td style={{padding:'4px 8px',textAlign:'right',fontFamily:'monospace',fontSize:11,
                  fontWeight:700,color:colors.accent2,borderTop:`2px solid ${colors.accent2}`,
                  background:'rgba(16,185,129,0.08)'}}>
                  {fmtN(Math.round(totalSelectedIBNR))}
                </td>
                <td style={{padding:'4px 8px',textAlign:'right',fontFamily:'monospace',fontSize:11,
                  fontWeight:700,color:colors.accent2,borderTop:`2px solid ${colors.accent2}`,
                  background:'rgba(16,185,129,0.08)'}}>
                  {fmtN(Math.round(totalSelectedUnpaid))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Summary stats */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(160px, 1fr))',gap:8,marginBottom:16}}>
          {[
            {label:'Selected Ultimate',value:fmtN(Math.round(totalSelectedUlt)),color:colors.accent2},
            {label:'Selected IBNR',value:fmtN(Math.round(totalSelectedIBNR)),color:colors.accent},
            {label:'Total Unpaid',value:fmtN(Math.round(totalSelectedUnpaid)),color:colors.accent5},
            {label:'Selected Loss Ratio',value:fmtPct(totalSelectedUlt/totalPrem),color:colors.accent3},
          ].map((s,i)=>(
            <div key={i} style={{background:colors.bgCard,border:`1px solid ${colors.border}`,borderRadius:6,padding:'8px 12px'}}>
              <div style={{fontSize:10,color:colors.textDim,marginBottom:2}}>{s.label}</div>
              <div style={{fontSize:16,fontWeight:700,color:s.color,fontFamily:'monospace'}}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Selection rationale */}
        <div style={{background:colors.bgCard,border:`1px solid ${colors.border}`,borderRadius:6,padding:12,marginBottom:12}}>
          <div style={{fontSize:12,fontWeight:700,color:colors.textBright,marginBottom:6}}>Default Selection Logic</div>
          <div style={{fontSize:11,color:colors.text,lineHeight:1.6}}>
            <span style={{color:colors.accent2,fontWeight:600}}>Chain Ladder</span> is selected for 
            mature accident years (≥75% developed) where credible development data exists and patterns 
            are stable. <span style={{color:colors.accent5,fontWeight:600}}>Bornhuetter-Ferguson</span> is 
            selected for immature years where the a priori expected loss ratio provides a more stable 
            anchor than extrapolating limited development experience. This is a standard actuarial 
            approach — as data matures, you let the data speak; for immature years, you lean on your prior.
          </div>
          <div style={{fontSize:11,color:colors.textDim,marginTop:6,fontStyle:'italic'}}>
            Click any cell to override. The green "Selected" column updates in real time.
          </div>
        </div>

        <Insight show={caseStr}>
          With case reserve strengthening active, the default selection of Incurred CL for mature years may 
          overstate reserves for accident years affected by the strengthening. Consider whether Paid CL or 
          BF Paid might be more appropriate for recent mature years where the strengthening has distorted 
          the incurred triangle.
        </Insight>
        <Insight show={paySpd}>
          Payment speed-up can make Paid CL unreliable since the development pattern has shifted. 
          BF methods are more robust here because they don't fully rely on historical development patterns 
          continuing into the future.
        </Insight>
      </div>
    );
  };

  const renderFreqSev = () => {
    if(!fs.sevTri) return null;
    const sevHeaders = ['AY',...DEV.map(d=>d+'mo')];
    const sevRows = YEARS.map((y,i)=>[y,...DEV.map((_,j)=>fs.sevTri[i][j]!==null?fmtN(Math.round(fs.sevTri[i][j])):'')]);
    const ctHeaders = ['AY','Ult Counts','Ult Severity','Ult Claims'];
    const ctRows = YEARS.map((y,i)=>[y, fmtN(fs.ultCounts[i]), fmtN(fs.ultSev[i]), fmtN(fs.ults[i])]);
    
    return (
      <div style={{marginTop:16,borderTop:`1px solid ${colors.border}`,paddingTop:12}}>
        <div style={{fontWeight:700,color:colors.textBright,fontSize:13,marginBottom:8}}>Frequency × Severity Detail</div>
        <TriTable headers={sevHeaders} rows={sevRows} title="Average Severity Triangle (Incurred / Reported Counts)" compact />
        <div style={{marginTop:8}}>
          <TriTable headers={ctHeaders} rows={ctRows} title="Projected Ultimates" compact />
        </div>
        <Insight show={true}>
          Frequency/Severity develops claim counts and average claim sizes separately, then multiplies them. 
          This can detect when shifts in average severity are distorting the aggregate loss triangle — 
          a pattern invisible to methods that only look at total dollars.
        </Insight>
      </div>
    );
  };

  return (
    <div style={{background:colors.bg,color:colors.text,minHeight:'100vh',fontFamily:'"IBM Plex Sans",system-ui,sans-serif'}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap');
        * { box-sizing: border-box; }
        input[type=range] { accent-color: ${colors.accent3}; }
        select:focus, input:focus { outline: 1px solid ${colors.accent}; }
        ::-webkit-scrollbar { height: 6px; width: 6px; }
        ::-webkit-scrollbar-track { background: ${colors.bg}; }
        ::-webkit-scrollbar-thumb { background: ${colors.bgLight}; border-radius: 3px; }
      `}</style>
      
      {/* Header */}
      <div style={{padding:'12px 16px',background:'linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%)',
        borderBottom:`1px solid ${colors.border}`}}>
        <div style={{fontSize:18,fontWeight:700,color:colors.textBright,letterSpacing:'-0.02em'}}>
          Reserving Sandbox
        </div>
        <div style={{fontSize:16,color:colors.textDim,marginTop:2}}>
          P&C Insurance Reserve Estimation - Interactive Multi Methods Comparison App
        </div>
      </div>

      {/* Controls bar */}
      <div style={{padding:'8px 16px',background:colors.bgCard,borderBottom:`1px solid ${colors.border}`,
        display:'flex',gap:16,alignItems:'center',flexWrap:'wrap'}}>
        <div>
          <label style={{fontSize:10,color:colors.textDim,display:'block',marginBottom:2}}>Line of Business</label>
          <select value={lob} onChange={e=>handleLobChange(e.target.value)}
            style={{padding:'4px 8px',background:colors.bgLight,color:colors.textBright,
              border:`1px solid ${colors.border}`,borderRadius:4,fontSize:12,minWidth:180}}>
            {Object.entries(LOBS).map(([k,v])=><option key={k} value={k}>{v.name}</option>)}
          </select>
        </div>
        
        <div style={{borderLeft:`1px solid ${colors.border}`,paddingLeft:16}}>
          <label style={{fontSize:10,color:colors.textDim,display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
            <input type="checkbox" checked={caseStr} onChange={e=>setCaseStr(e.target.checked)} />
            Case Reserve Strengthening
          </label>
          {caseStr && (
            <div style={{display:'flex',alignItems:'center',gap:4,marginTop:2}}>
              <span style={{fontSize:10,color:colors.textDim}}>Mild</span>
              <input type="range" min={10} max={100} value={Math.round(caseStrDeg*100)}
                onChange={e=>setCaseStrDeg(parseInt(e.target.value)/100)} style={{width:80}} />
              <span style={{fontSize:10,color:colors.textDim}}>Severe</span>
            </div>
          )}
        </div>
        
        <div style={{borderLeft:`1px solid ${colors.border}`,paddingLeft:16}}>
          <label style={{fontSize:10,color:colors.textDim,display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
            <input type="checkbox" checked={paySpd} onChange={e=>setPaySpd(e.target.checked)} />
            Payment Speed-Up
          </label>
          {paySpd && (
            <div style={{display:'flex',alignItems:'center',gap:4,marginTop:2}}>
              <span style={{fontSize:10,color:colors.textDim}}>Mild</span>
              <input type="range" min={10} max={100} value={Math.round(paySpdDeg*100)}
                onChange={e=>setPaySpdDeg(parseInt(e.target.value)/100)} style={{width:80}} />
              <span style={{fontSize:10,color:colors.textDim}}>Severe</span>
            </div>
          )}
        </div>

        <div style={{borderLeft:`1px solid ${colors.border}`,paddingLeft:16,display:'flex',alignItems:'center',gap:8}}>
          <button onClick={regenerateData}
            style={{padding:'4px 12px',borderRadius:4,border:`1px solid ${colors.accent}`,cursor:'pointer',
              fontSize:11,background:'transparent',color:colors.accent,fontWeight:600,
              transition:'all 0.15s'}}>
            ↻ New Data
          </button>
          <span style={{fontSize:10,color:colors.textDim,fontFamily:'monospace'}}>Seed: {dataSeed}</span>
        </div>
      </div>

      {/* Tabs */}
      <div style={{display:'flex',borderBottom:`1px solid ${colors.border}`,background:colors.bgCard}}>
        {tabs.map((t,i)=>(
          <button key={i} onClick={()=>setTab(i)}
            style={{padding:'8px 16px',border:'none',cursor:'pointer',fontSize:12,fontWeight:600,
              background:tab===i?colors.bg:'transparent',
              color:tab===i?colors.accent:colors.textDim,
              borderBottom:tab===i?`2px solid ${colors.accent}`:'2px solid transparent'}}>
            {t}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{padding:16,maxHeight:'calc(100vh - 180px)',overflowY:'auto'}}>
        {tab === 0 && renderTriangles()}
        {tab === 1 && renderLDFSelection()}
        {tab === 2 && (
          <div>
            {renderMethods()}
            {renderFreqSev()}
          </div>
        )}
        {tab === 3 && renderDiagnostics()}
        {tab === 4 && renderComparison()}
        {tab === 5 && renderSelection()}
      </div>
    </div>
  );
}
