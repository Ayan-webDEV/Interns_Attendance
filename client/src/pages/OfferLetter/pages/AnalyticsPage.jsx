import React, { useEffect, useState } from "react";
import AnalyticsDashboard from "../components/dashboard/AnalyticsDashboard.jsx";
import AnalyticsSkeleton from "../skeletons/AnalyticsSkeleton.jsx";
import { getDashboardStats } from "../services/dashboardService.js";
import styles from "./AnalyticsPage.module.css";
export default function AnalyticsPage(){
  const [payload,setPayload]=useState(null);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
  const load=async()=>{setLoading(true);setError("");try{setPayload(await getDashboardStats());}catch(err){setError(err.message||"Could not load Offer Letter analytics.");}finally{setLoading(false);}};
  useEffect(()=>{load();},[]);
  if(loading)return <AnalyticsSkeleton/>;
  return <div className={styles.componentRoot}><AnalyticsDashboard stats={payload?.stats||{}} dailyTrend={payload?.dailyTrend||[]} loading={false} error={error} onRetry={load}/></div>;
}
