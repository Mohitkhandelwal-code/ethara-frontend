import { useState, useEffect, useMemo } from 'react';
import { FiCalendar, FiCheckCircle, FiXCircle, FiDownload, FiClock } from 'react-icons/fi';
import { attendanceAPI, employeeAPI } from '../services/api';

const Attendance = () => {
  const [attendance, setAttendance] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [filteredAttendance, setFilteredAttendance] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [viewMode, setViewMode] = useState('table'); // 'table' or 'card'

  // Fetch data on component mount and ensure it's loaded from PostgreSQL
  useEffect(() => {
    fetchData();
  }, []);

  // Filter attendance by selected date whenever date or attendance data changes
  useEffect(() => {
    if (attendance.length > 0 || selectedDate) {
      filterByDate();
    }
  }, [selectedDate, attendance]);

  const fetchData = async () => {
    try {
      setLoading(true);
      console.log('Fetching attendance and employee data from PostgreSQL...');
      
      // Fetch both attendance and employees in parallel
      const [attendanceRes, employeesRes] = await Promise.all([
        attendanceAPI.getAll(),
        employeeAPI.getAll(),
      ]);
      
      // Ensure we have valid data
      const attendanceData = Array.isArray(attendanceRes?.data) ? attendanceRes.data : [];
      const employeesData = Array.isArray(employeesRes?.data) ? employeesRes.data : [];
      
      console.log('Fetched data:', {
        attendanceCount: attendanceData.length,
        employeesCount: employeesData.length,
        selectedDate
      });
      
      // Set the raw attendance data (all records from DB)
      setAttendance(attendanceData);
      setEmployees(employeesData);
      
      // Filter will be applied by the useEffect hook above
      // Don't set filteredAttendance here - let the filterByDate effect handle it
    } catch (error) {
      console.error('Error fetching data from PostgreSQL:', error);
      console.error('Error details:', {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status
      });
      // Set empty arrays on error to prevent stale data
      setAttendance([]);
      setEmployees([]);
      setFilteredAttendance([]);
    } finally {
      setLoading(false);
    }
  };

  const filterByDate = () => {
    // If no date selected or no attendance data, show empty
    if (!selectedDate || !attendance || attendance.length === 0) {
      setFilteredAttendance([]);
      return;
    }
    
    // Normalize dates to YYYY-MM-DD format for comparison
    // Backend should return dates as YYYY-MM-DD strings, but handle Date objects too
    const filtered = attendance.filter((att) => {
      if (!att || !att.date) return false;
      
      let attDate;
      if (att.date instanceof Date) {
        // Use UTC methods to avoid timezone shifts
        attDate = `${att.date.getUTCFullYear()}-${String(att.date.getUTCMonth() + 1).padStart(2, '0')}-${String(att.date.getUTCDate()).padStart(2, '0')}`;
      } else if (typeof att.date === 'string') {
        // Extract date part if it includes time
        attDate = att.date.split('T')[0];
      } else {
        attDate = String(att.date);
      }
      
      return attDate === selectedDate;
    });
    
    console.log('Filtered attendance by date:', {
      selectedDate,
      totalRecords: attendance.length,
      filteredCount: filtered.length
    });
    
    setFilteredAttendance(filtered);
  };

  const handleMarkAttendance = async (employeeId, status) => {
    if (!employeeId || !status || !selectedDate) {
      console.error('Missing required data:', { employeeId, status, selectedDate });
      alert('Missing required information. Please try again.');
      return;
    }

    try {
      console.log('Marking attendance:', { employeeId, status, selectedDate });
      
      // Mark attendance
      const result = await attendanceAPI.markAttendance(employeeId, selectedDate, status);
      console.log('Attendance marked successfully:', result);
      
      // Add the newly marked attendance to the current attendance list immediately
      if (result?.data) {
        const newAttendance = result.data;
        
        // Normalize the new attendance date for comparison
        const newAttDate = newAttendance.date instanceof Date 
          ? `${newAttendance.date.getUTCFullYear()}-${String(newAttendance.date.getUTCMonth() + 1).padStart(2, '0')}-${String(newAttendance.date.getUTCDate()).padStart(2, '0')}`
          : typeof newAttendance.date === 'string' 
            ? newAttendance.date.split('T')[0] 
            : newAttendance.date;
        
        // Check if this attendance already exists in the list
        const existingIndex = attendance.findIndex((att) => {
          // Normalize dates for comparison
          let attDate;
          if (att.date instanceof Date) {
            attDate = `${att.date.getUTCFullYear()}-${String(att.date.getUTCMonth() + 1).padStart(2, '0')}-${String(att.date.getUTCDate()).padStart(2, '0')}`;
          } else if (typeof att.date === 'string') {
            attDate = att.date.split('T')[0];
          } else {
            attDate = att.date;
          }
          return att.employeeId === newAttendance.employeeId && attDate === newAttDate;
        });
        
        let updatedAttendance;
        if (existingIndex >= 0) {
          // Update existing record
          updatedAttendance = [...attendance];
          // Ensure the date is in the correct format
          updatedAttendance[existingIndex] = {
            ...newAttendance,
            date: newAttDate // Use normalized date
          };
        } else {
          // Add new record with normalized date
          updatedAttendance = [...attendance, {
            ...newAttendance,
            date: newAttDate // Use normalized date
          }];
        }
        
        setAttendance(updatedAttendance);
        
        // Filter by selected date
        const filtered = updatedAttendance.filter((att) => {
          let attDate;
          if (att.date instanceof Date) {
            // Use UTC methods to avoid timezone shifts
            attDate = `${att.date.getUTCFullYear()}-${String(att.date.getUTCMonth() + 1).padStart(2, '0')}-${String(att.date.getUTCDate()).padStart(2, '0')}`;
          } else if (typeof att.date === 'string') {
            attDate = att.date.split('T')[0];
          } else {
            attDate = att.date;
          }
          return attDate === selectedDate;
        });
        console.log('Filtered attendance for date:', selectedDate, filtered);
        console.log('Stats will be:', {
          present: filtered.filter(att => String(att.status).toUpperCase() === 'PRESENT').length,
          absent: filtered.filter(att => String(att.status).toUpperCase() === 'ABSENT').length,
          total: filtered.length
        });
        setFilteredAttendance(filtered);
      } else {
        // Fallback: refresh all data if result structure is unexpected
        console.log('Unexpected result structure, refreshing all data...');
        const attendanceRes = await attendanceAPI.getAll();
        const updatedAttendance = attendanceRes.data;
        setAttendance(updatedAttendance);
        const filtered = updatedAttendance.filter((att) => {
          let attDate;
          if (att.date instanceof Date) {
            // Use UTC methods to avoid timezone shifts
            attDate = `${att.date.getUTCFullYear()}-${String(att.date.getUTCMonth() + 1).padStart(2, '0')}-${String(att.date.getUTCDate()).padStart(2, '0')}`;
          } else if (typeof att.date === 'string') {
            attDate = att.date.split('T')[0];
          } else {
            attDate = att.date;
          }
          return attDate === selectedDate;
        });
        setFilteredAttendance(filtered);
      }
    } catch (error) {
      console.error('Error marking attendance:', error);
      console.error('Error details:', {
        message: error.message,
        response: error.response?.data,
        httpStatus: error.response?.status,
        employeeId,
        attendanceStatus: status,
        selectedDate
      });
      
      const errorMessage = error.response?.data?.message || error.message || 'Error marking attendance. Please try again.';
      alert(`Error: ${errorMessage}`);
    }
  };

  const getAttendanceForEmployee = (employeeId) => {
    return filteredAttendance.find((att) => {
      // Normalize both dates to YYYY-MM-DD format for comparison
      // Backend should return dates as YYYY-MM-DD strings, but handle Date objects too
      let attDate;
      if (att.date instanceof Date) {
        // Use UTC methods to avoid timezone shifts
        attDate = `${att.date.getUTCFullYear()}-${String(att.date.getUTCMonth() + 1).padStart(2, '0')}-${String(att.date.getUTCDate()).padStart(2, '0')}`;
      } else if (typeof att.date === 'string') {
        // Extract date part if it includes time
        attDate = att.date.split('T')[0];
      } else {
        attDate = att.date;
      }
      return att.employeeId === employeeId && attDate === selectedDate;
    });
  };

  const exportToCSV = () => {
    const headers = ['Date', 'Employee ID', 'Employee Name', 'Status', 'Check In', 'Check Out'];
    const rows = filteredAttendance.map((att) => [
      att.date,
      att.employeeId,
      att.employeeName,
      att.status,
      att.checkIn || 'N/A',
      att.checkOut || 'N/A',
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.map((cell) => `"${cell}"`).join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${selectedDate}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  // Calculate stats using useMemo - based on employees, not attendance records
  // This ensures Total = employees.length and Present + Absent <= Total
  const todayStats = useMemo(() => {
    // Total should be the number of employees
    const totalEmployees = employees.length;
    
    // Count present and absent by checking each employee's attendance for the selected date
    let present = 0;
    let absent = 0;
    
    employees.forEach((employee) => {
      // Find attendance record for this employee on the selected date
      const empAttendance = filteredAttendance.find((att) => {
        // Normalize dates for comparison
        let attDate;
        if (att.date instanceof Date) {
          attDate = `${att.date.getUTCFullYear()}-${String(att.date.getUTCMonth() + 1).padStart(2, '0')}-${String(att.date.getUTCDate()).padStart(2, '0')}`;
        } else if (typeof att.date === 'string') {
          attDate = att.date.split('T')[0];
        } else {
          attDate = att.date;
        }
        return att.employeeId === employee.id && attDate === selectedDate;
      });
      
      if (empAttendance && empAttendance.status) {
        const status = String(empAttendance.status).toUpperCase();
        if (status === 'PRESENT') {
          present++;
        } else if (status === 'ABSENT') {
          absent++;
        }
      }
    });
    
    const stats = {
      present,
      absent,
      total: totalEmployees, // Total should be number of employees
    };
    
    // Debug log to verify stats calculation
    console.log('Calculating stats:', {
      totalEmployees: employees.length,
      filteredAttendanceCount: filteredAttendance.length,
      present,
      absent,
      total: totalEmployees,
      selectedDate
    });
    
    return stats;
  }, [employees, filteredAttendance, selectedDate]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Attendance</h1>
          <p className="text-gray-600 dark:text-gray-400 mt-1">
            Manage and track employee attendance
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={exportToCSV}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
          >
            <FiDownload size={18} />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
          <div className="flex gap-2 bg-gray-100 dark:bg-gray-700 rounded-lg p-1">
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-gray-600 text-indigo-600 dark:text-indigo-400 shadow'
                  : 'text-gray-600 dark:text-gray-400'
              }`}
            >
              Table
            </button>
            <button
              onClick={() => setViewMode('card')}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                viewMode === 'card'
                  ? 'bg-white dark:bg-gray-600 text-indigo-600 dark:text-indigo-400 shadow'
                  : 'text-gray-600 dark:text-gray-400'
              }`}
            >
              Cards
            </button>
          </div>
        </div>
      </div>

      {/* Date Filter & Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-lg">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            <FiCalendar className="inline mr-2" />
            Select Date
          </label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          />
        </div>
        <div className="bg-green-50 dark:bg-green-900/20 rounded-xl p-4 shadow-lg" key={`present-${todayStats.present}-${selectedDate}`}>
          <div className="flex items-center gap-2 mb-1">
            <FiCheckCircle className="text-green-600 dark:text-green-400" size={20} />
            <span className="text-sm font-medium text-gray-600 dark:text-gray-400">Present</span>
          </div>
          <p className="text-2xl font-bold text-green-600 dark:text-green-400">{todayStats.present}</p>
        </div>
        <div className="bg-red-50 dark:bg-red-900/20 rounded-xl p-4 shadow-lg" key={`absent-${todayStats.absent}-${selectedDate}`}>
          <div className="flex items-center gap-2 mb-1">
            <FiXCircle className="text-red-600 dark:text-red-400" size={20} />
            <span className="text-sm font-medium text-gray-600 dark:text-gray-400">Absent</span>
          </div>
          <p className="text-2xl font-bold text-red-600 dark:text-red-400">{todayStats.absent}</p>
        </div>
        <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-xl p-4 shadow-lg" key={`total-${todayStats.total}-${selectedDate}`}>
          <div className="flex items-center gap-2 mb-1">
            <FiClock className="text-indigo-600 dark:text-indigo-400" size={20} />
            <span className="text-sm font-medium text-gray-600 dark:text-gray-400">Total</span>
          </div>
          <p className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">{todayStats.total}</p>
        </div>
      </div>

      {/* Attendance View */}
      {viewMode === 'table' ? (
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 dark:bg-gray-700">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    Employee ID
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    Name
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    Check In
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    Check Out
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
                {employees.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-8 text-center text-gray-500 dark:text-gray-400">
                      No employees found
                    </td>
                  </tr>
                ) : (
                  employees.map((employee) => {
                    const empAttendance = getAttendanceForEmployee(employee.id);
                    return (
                      <tr
                        key={employee.id}
                        className="hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                      >
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                          {employee.id}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-white">
                          {employee.name}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                          {empAttendance ? (
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-medium ${
                                empAttendance.status === 'Present' || empAttendance.status === 'PRESENT'
                                  ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                                  : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300'
                              }`}
                            >
                              {empAttendance.status}
                            </span>
                          ) : (
                            <span className="px-2 py-1 rounded-full text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400">
                              Not Marked
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-400">
                          {empAttendance?.checkIn || 'N/A'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-400">
                          {empAttendance?.checkOut || 'N/A'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleMarkAttendance(employee.id, 'Present');
                              }}
                              className="px-3 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded-lg hover:bg-green-200 dark:hover:bg-green-900/50 transition-colors text-xs font-medium cursor-pointer"
                            >
                              Present
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleMarkAttendance(employee.id, 'Absent');
                              }}
                              className="px-3 py-1 bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-200 dark:hover:bg-red-900/50 transition-colors text-xs font-medium cursor-pointer"
                            >
                              Absent
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {employees.map((employee) => {
            const empAttendance = getAttendanceForEmployee(employee.id);
            return (
              <div
                key={employee.id}
                className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-lg hover:shadow-xl transition-shadow"
              >
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                      {employee.name}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400">ID: {employee.id}</p>
                  </div>
                  {empAttendance && (
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-medium ${
                        empAttendance.status === 'Present' || empAttendance.status === 'PRESENT'
                          ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                          : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {empAttendance.status}
                    </span>
                  )}
                </div>
                <div className="space-y-2 mb-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600 dark:text-gray-400">Check In:</span>
                    <span className="text-gray-900 dark:text-white font-medium">
                      {empAttendance?.checkIn || 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600 dark:text-gray-400">Check Out:</span>
                    <span className="text-gray-900 dark:text-white font-medium">
                      {empAttendance?.checkOut || 'N/A'}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleMarkAttendance(employee.id, 'Present');
                    }}
                    className="flex-1 px-3 py-2 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded-lg hover:bg-green-200 dark:hover:bg-green-900/50 transition-colors text-sm font-medium cursor-pointer"
                  >
                    <FiCheckCircle className="inline mr-1" size={16} />
                    Present
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleMarkAttendance(employee.id, 'Absent');
                    }}
                    className="flex-1 px-3 py-2 bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-200 dark:hover:bg-red-900/50 transition-colors text-sm font-medium cursor-pointer"
                  >
                    <FiXCircle className="inline mr-1" size={16} />
                    Absent
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Attendance;
