'use client';
import ReportPage from './ReportPage';
import Performance from './Performance';
import {useEffect,useState} from 'react';
import {endOfMonth} from '../lib/sales-range.mjs';
import {comparisonRange} from '../lib/comparison-range.mjs';

function ComparisonDates({range,defaultRange,apply}) {
  const [from,setFrom]=useState(range.from),[to,setTo]=useState(range.to),[error,setError]=useState('');
  useEffect(()=>{setFrom(range.from);setTo(range.to);setError('');},[range.from,range.to]);
  return <form className="sales-custom-range comparison-date-control" aria-label="GRN vs Sales date range"
    onSubmit={e=>{e.preventDefault();try{comparisonRange(from,to);setError('');apply({comparisonFrom:from,comparisonTo:to});}catch(e){setError(e.message);}}}>
    <label>From date<input type="date" aria-label="From date" required value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label>
    <label>To date<input type="date" aria-label="To date" required value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label>
    <button type="submit" className="primary">Apply dates</button>
    <button type="button" className="secondary" onClick={()=>{setFrom(defaultRange.from);setTo(defaultRange.to);setError('');apply({comparisonFrom:'',comparisonTo:''});}}>Reset dates</button>
    {error&&<p role="alert">{error}</p>}
  </form>;
}
import { filterSummary, leadCategory } from './ChartPanel';
import { filterData } from '../lib/insights.mjs';

export default function ComparisonReport() {
  return (
    <ReportPage
      section="COMPARISON"
      title="GRN vs Sales"
      description="Received against sold quantities, with the same months and category rules on both sides."
      hide={['location']}
      period={false}
      className="comparison-compact"
    >
      {({ data, m, f, apply }) => {
        // GRN and sales use different locations, so they are chosen separately below.
        const filters = { ...f, location: undefined };
        const defaultRange={from:m.from+'-01',to:endOfMonth(m.to)};
        const custom=f.comparisonFrom&&f.comparisonTo?{from:f.comparisonFrom,to:f.comparisonTo}:null;
        return (
          <>
            {!!f.location?.length && (
              <p className="datanote">
                The dashboard location filter is not applied here. Use the GRN location and Sales
                location lists below.
              </p>
            )}
            <Performance
              data={filterData(data, filters)}
              initialMode="comparison"
              fixed
              monthlyComparisons
              dateRange={custom}
              dateControls={<ComparisonDates range={custom||defaultRange} defaultRange={defaultRange} apply={apply}/> }
              period={{ from: m.from, to: m.to }}
              filterNote={filterSummary(filters)}
              lead={leadCategory(filters)}
            />
          </>
        );
      }}
    </ReportPage>
  );
}
