import React, { useEffect, useState } from "react";
import EmailHistoryDashboard from "../components/dashboard/EmailHistoryDashboard.jsx";
import EmailHistorySkeleton from "../skeletons/EmailHistorySkeleton.jsx";
import { getEmailEvents } from "../services/dashboardService.js";
import styles from "./EmailHistoryPage.module.css";
export default function EmailHistoryPage(){
  const [events,setEvents]=useState([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
  const load=async()=>{setLoading(true);setError("");try{const result=await getEmailEvents({page:1,limit:100});setEvents(result?.events||result?.records||[]);}catch(err){setError(err.message||"Could not load Offer Letter email history.");}finally{setLoading(false);}};
  useEffect(()=>{load();},[]);
  if(loading)return <EmailHistorySkeleton/>;
  return <div className={styles.componentRoot}><EmailHistoryDashboard events={events} loading={false} error={error} onRetry={load}/></div>;
}
