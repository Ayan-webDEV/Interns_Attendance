import React, { useEffect, useState } from "react";
import OverviewDashboard from "../components/dashboard/OverviewDashboard.jsx";
import OverviewSkeleton from "../skeletons/OverviewSkeleton.jsx";
import { getDashboardStats } from "../services/dashboardService.js";
import styles from "./OverviewPage.module.css";

export default function OverviewPage(){
  const [payload,setPayload]=useState(null); const [loading,setLoading]=useState(true); const [error,setError]=useState("");
  const load=async()=>{setLoading(true);setError("");try{const result=await getDashboardStats();setPayload(result||{});}catch(err){setError(err.message||"Could not load Offer Letter overview.");}finally{setLoading(false);}};
  useEffect(()=>{load();},[]);
  if(loading)return <OverviewSkeleton/>;
  return <div className={styles.componentRoot}><OverviewDashboard stats={payload?.stats||{}} dailyTrend={payload?.dailyTrend||[]} recentActivity={payload?.recentActivity||[]} loading={false} error={error} onRetry={load} onViewAll={()=>window.location.assign("/admin/offer-letter/email-history")}/></div>;
}
