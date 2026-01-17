import axios from 'axios';

// Use environment variable or empty string for relative URLs (uses Vite proxy in dev)
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

// Create axios instance with default config
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000, // 10 second timeout
});

// Add request interceptor for debugging
api.interceptors.request.use(
  (config) => {
    console.log(`[API Request] ${config.method?.toUpperCase()} ${config.url}`);
    return config;
  },
  (error) => {
    console.error('[API Request Error]', error);
    return Promise.reject(error);
  }
);

// Add response interceptor for debugging and error handling
api.interceptors.response.use(
  (response) => {
    console.log(`[API Response] ${response.config.method?.toUpperCase()} ${response.config.url}`, response.status);
    return response;
  },
  (error) => {
    console.error('[API Error]', {
      url: error.config?.url,
      method: error.config?.method,
      status: error.response?.status,
      message: error.message,
      responseData: error.response?.data,
      code: error.code // ECONNREFUSED, ETIMEDOUT, etc.
    });
    return Promise.reject(error);
  }
);

// Transform backend employee data to frontend format
const transformEmployee = (employee) => {
  // Build name from firstName and lastName, handling cases where lastName might be empty or duplicate
  let name;
  const firstName = (employee.firstName || '').trim();
  const lastName = (employee.lastName || '').trim();
  
  if (firstName && lastName) {
    // Both names exist
    // Check if they're the same (to avoid "mohit mohit" duplication)
    if (firstName.toLowerCase() === lastName.toLowerCase()) {
      // They're the same, only show firstName
      name = firstName;
    } else {
      // They're different, combine them
      name = `${firstName} ${lastName}`;
    }
  } else if (firstName) {
    // Only firstName exists
    name = firstName;
  } else if (lastName) {
    // Only lastName exists (unlikely but handle it)
    name = lastName;
  } else if (employee.full_name) {
    name = employee.full_name.trim();
  } else if (employee.name) {
    name = employee.name.trim();
  } else {
    name = 'Unknown';
  }
  
  return {
    id: employee.id,
    name: name,
    email: employee.email,
    department: employee.department || '',
    phone: employee.phone || '',
    position: employee.position || '',
    employee_id: employee.employeeId || employee.employee_id,
  };
};

// Normalize status from backend format (PRESENT, ABSENT) to frontend format (Present, Absent)
const normalizeStatus = (status) => {
  if (!status) return 'Present';
  const statusUpper = status.toUpperCase();
  const statusMap = {
    'PRESENT': 'Present',
    'ABSENT': 'Absent',
    'LATE': 'Late',
    'HALF_DAY': 'Half Day',
    'ON_LEAVE': 'On Leave'
  };
  return statusMap[statusUpper] || status;
};

// Transform backend attendance data to frontend format
const transformAttendance = (attendance, employees) => {
  const employeeMap = {};
  employees.forEach(emp => {
    employeeMap[emp.id] = emp;
  });
  
  return attendance.map(att => {
    // Handle date format - backend should now return YYYY-MM-DD string
    // But handle both Date objects and strings for safety
    let date;
    if (att.date instanceof Date) {
      // Use UTC methods to avoid timezone shifts
      date = `${att.date.getUTCFullYear()}-${String(att.date.getUTCMonth() + 1).padStart(2, '0')}-${String(att.date.getUTCDate()).padStart(2, '0')}`;
    } else if (typeof att.date === 'string') {
      // Extract date part if it includes time
      date = att.date.split('T')[0];
    } else {
      date = att.date;
    }
    
    return {
      id: att.id,
      employeeId: att.employeeId || att.employee_id,
      employeeName: employeeMap[att.employeeId || att.employee_id]?.name || 'Unknown',
      date: date,
      status: normalizeStatus(att.status),
      checkIn: att.checkIn ? (att.checkIn instanceof Date ? att.checkIn.toISOString() : att.checkIn) : null,
      checkOut: att.checkOut ? (att.checkOut instanceof Date ? att.checkOut.toISOString() : att.checkOut) : null,
    };
  });
};

// Employee API
export const employeeAPI = {
  getAll: async () => {
    try {
      // Request with high limit to get all employees
      const response = await api.get('/api/employees', {
        params: {
          limit: 1000, // Get all employees
          page: 1
        }
      });
      // Backend returns: { success: true, data: [...], pagination: {...} }
      const employees = response.data.data || response.data || [];
      const transformed = Array.isArray(employees) 
        ? employees.map(transformEmployee)
        : [];
      return { data: transformed };
    } catch (error) {
      console.error('Error fetching employees:', error);
      throw error;
    }
  },
  
  getById: async (id) => {
    try {
      const response = await api.get('/api/employees');
      // Backend returns: { success: true, data: [...], pagination: {...} }
      const employees = response.data.data || response.data || [];
      const employee = Array.isArray(employees) 
        ? employees.find(emp => emp.id === id || emp.id === String(id))
        : null;
      return { data: employee ? transformEmployee(employee) : null };
    } catch (error) {
      console.error('Error fetching employee:', error);
      throw error;
    }
  },
  
  create: async (employeeData) => {
    try {
      // Backend expects: employeeId, firstName, lastName, email, department, etc.
      const fullName = (employeeData.name || '').trim();
      const nameParts = fullName.split(/\s+/).filter(part => part.length > 0);
      
      // Ensure we have at least a first name
      if (nameParts.length === 0) {
        throw new Error('Name is required');
      }
      
      const firstName = nameParts[0];
      // If only one name provided, use empty string for last name
      // Otherwise, join all remaining parts as last name
      const lastName = nameParts.length > 1 
        ? nameParts.slice(1).join(' ') 
        : ''; // Use empty string if only one name provided
      
      // Generate employeeId if not provided
      const employeeId = employeeData.employee_id || `EMP${Date.now()}`;
      
      // Validate required fields
      if (!employeeData.email || !employeeData.email.trim()) {
        throw new Error('Email is required');
      }
      
      const payload = {
        employeeId: employeeId,
        firstName: firstName,
        lastName: lastName || '', // Ensure lastName is always a string, even if empty
        email: employeeData.email.trim(),
        department: employeeData.department || null,
        phone: employeeData.phone || null,
        position: employeeData.position || null,
        status: 'ACTIVE'
      };
      
      console.log('Creating employee with payload:', payload);
      
      const response = await api.post('/api/employees', payload);
      // Backend returns: { success: true, data: {...} }
      const employee = response.data.data || response.data;
      return { data: transformEmployee(employee) };
    } catch (error) {
      console.error('Error creating employee:', error);
      // Log the error response for debugging
      if (error.response) {
        console.error('Error response:', error.response.data);
        throw new Error(error.response.data?.message || 'Failed to create employee');
      }
      throw error;
    }
  },
  
  update: async (id, employeeData) => {
    try {
      // Get the existing employee to preserve employeeId
      const existingRes = await employeeAPI.getById(id);
      const existing = existingRes.data;
      
      if (!existing) {
        throw new Error('Employee not found');
      }
      
      // Backend expects: employeeId, firstName, lastName, email, department, etc.
      const fullName = (employeeData.name || '').trim();
      const nameParts = fullName.split(/\s+/).filter(part => part.length > 0);
      
      if (nameParts.length === 0) {
        throw new Error('Name is required');
      }
      
      const firstName = nameParts[0];
      const lastName = nameParts.length > 1 
        ? nameParts.slice(1).join(' ') 
        : ''; // Use empty string if only one name provided
      
      const payload = {
        employeeId: existing.employee_id, // Preserve existing employeeId
        firstName: firstName,
        lastName: lastName,
        email: employeeData.email.trim(),
        department: employeeData.department || null,
        phone: employeeData.phone || null,
        position: employeeData.position || null,
      };
      
      console.log('Updating employee with payload:', payload);
      
      const response = await api.put(`/api/employees/${id}`, payload);
      // Backend returns: { success: true, data: {...} }
      const employee = response.data.data || response.data;
      return { data: transformEmployee(employee) };
    } catch (error) {
      console.error('Error updating employee:', error);
      if (error.response) {
        console.error('Error response:', error.response.data);
        throw new Error(error.response.data?.message || 'Failed to update employee');
      }
      throw error;
    }
  },
  
  delete: async (id) => {
    try {
      await api.delete(`/api/employees/${id}`);
      return { data: { success: true } };
    } catch (error) {
      console.error('Error deleting employee:', error);
      throw error;
    }
  },
};

// Attendance API
export const attendanceAPI = {
  getAll: async () => {
    try {
      console.log('Fetching all attendance records from PostgreSQL...');
      
      // Get all employees first
      let employeesRes;
      try {
        employeesRes = await employeeAPI.getAll();
      } catch (error) {
        console.error('Failed to fetch employees, cannot fetch attendance:', error);
        // If we can't fetch employees, we can't fetch attendance either
        throw new Error(`Failed to fetch employees: ${error.message || 'Unknown error'}`);
      }
      
      const employees = employeesRes?.data || [];
      
      if (!Array.isArray(employees)) {
        console.error('Invalid employees data format:', employeesRes);
        throw new Error('Invalid employees data format received from server');
      }
      
      if (employees.length === 0) {
        console.warn('No employees found, returning empty attendance array');
        return { data: [] };
      }
      
      console.log(`Fetching attendance for ${employees.length} employees...`);
      
      // Backend only has GET /api/attendance/employee/:employeeId
      // So we need to fetch attendance for each employee
      const attendancePromises = employees.map(emp => 
        api.get(`/api/attendance/employee/${emp.id}`)
          .then(response => {
            // Handle successful response
            return response;
          })
          .catch(error => {
            // Log error but don't fail the entire request
            console.warn(`Failed to fetch attendance for employee ${emp.id}:`, error.message);
            // Return empty attendances array for this employee
            return { 
              data: { 
                success: true, 
                data: { 
                  attendances: [],
                  employee: emp
                } 
              } 
            };
          })
      );
      
      const attendanceResponses = await Promise.all(attendancePromises);
      
      // Flatten all attendance records
      const allAttendance = [];
      attendanceResponses.forEach((response, index) => {
        const responseData = response.data?.data || response.data;
        
        // Backend returns: { success: true, data: { employee: {...}, attendances: [...] } }
        if (responseData?.attendances && Array.isArray(responseData.attendances)) {
          allAttendance.push(...responseData.attendances);
        } else if (Array.isArray(responseData)) {
          // Fallback: if responseData itself is an array
          allAttendance.push(...responseData);
        } else if (responseData?.data?.attendances && Array.isArray(responseData.data.attendances)) {
          // Another possible structure
          allAttendance.push(...responseData.data.attendances);
        }
      });
      
      console.log(`Fetched ${allAttendance.length} attendance records from PostgreSQL`);
      
      // Transform the attendance data to frontend format
      const transformed = transformAttendance(allAttendance, employees);
      
      console.log(`Transformed to ${transformed.length} attendance records`);
      
      return { data: transformed };
    } catch (error) {
      console.error('Error fetching attendance from PostgreSQL:', error);
      console.error('Error details:', {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status
      });
      // Return empty array on error, but log it so we know something went wrong
      return { data: [] };
    }
  },
  
  getByDate: async (date) => {
    try {
      const allRes = await attendanceAPI.getAll();
      const filtered = allRes.data.filter(att => att.date === date);
      return { data: filtered };
    } catch (error) {
      console.error('Error fetching attendance by date:', error);
      return { data: [] };
    }
  },
  
  markAttendance: async (employeeId, date, status) => {
    try {
      // Backend expects: employeeId, date, status, checkIn, checkOut, etc.
      // Convert frontend status format to backend format
      const statusMap = {
        'Present': 'PRESENT',
        'Absent': 'ABSENT',
        'Late': 'LATE',
        'Half Day': 'HALF_DAY',
        'On Leave': 'ON_LEAVE'
      };
      const backendStatus = statusMap[status] || status.toUpperCase();
      
      // Ensure date is in YYYY-MM-DD format (no time component)
      const dateStr = typeof date === 'string' 
        ? date.split('T')[0]  // Extract date part if it includes time
        : date instanceof Date
          ? date.toISOString().split('T')[0]
          : date;
      
      const payload = {
        employeeId: employeeId,
        date: dateStr,  // Send as YYYY-MM-DD string
        status: backendStatus,
      };
      
      console.log('Sending attendance payload:', payload);
      
      const response = await api.post('/api/attendance', payload);
      
      // Backend returns: { success: true, data: {...} }
      const attendance = response.data.data || response.data;
      
      // Get employee name for the response
      const employeesRes = await employeeAPI.getAll();
      const employee = employeesRes.data.find(emp => emp.id === employeeId);
      
      const attDate = attendance.date instanceof Date 
        ? attendance.date.toISOString().split('T')[0]
        : typeof attendance.date === 'string' 
          ? attendance.date.split('T')[0] 
          : attendance.date;
      
      return {
        data: {
          id: attendance.id,
          employeeId: attendance.employeeId || attendance.employee_id,
          employeeName: employee?.name || 'Unknown',
          date: attDate,
          status: normalizeStatus(attendance.status || status),
          checkIn: attendance.checkIn || null,
          checkOut: attendance.checkOut || null,
        },
      };
    } catch (error) {
      console.error('Error marking attendance:', error);
      throw error;
    }
  },
  
  getStats: async () => {
    try {
      // Backend doesn't have stats endpoint, calculate from data
      const employeesRes = await employeeAPI.getAll();
      const employees = employeesRes.data;
      const today = new Date().toISOString().split('T')[0];
      
      // Get today's attendance
      const todayAttendanceRes = await attendanceAPI.getByDate(today);
      const todayAttendance = todayAttendanceRes.data;
      const present = todayAttendance.filter(att => 
        att.status === 'PRESENT' || att.status === 'Present' || att.status === 'present'
      ).length;
      const absent = todayAttendance.filter(att => 
        att.status === 'ABSENT' || att.status === 'Absent' || att.status === 'absent'
      ).length;
      
      // Weekly stats - get attendance for last 7 days
      const weekDates = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        weekDates.push(date.toISOString().split('T')[0]);
      }
      
      const weeklyDataPromises = weekDates.map(async (date) => {
        const dayRes = await attendanceAPI.getByDate(date);
        const dayAttendance = dayRes.data;
        return {
          date: new Date(date).toLocaleDateString('en-US', { weekday: 'short' }),
          present: dayAttendance.filter(att => 
            att.status === 'PRESENT' || att.status === 'Present' || att.status === 'present'
          ).length,
          absent: dayAttendance.filter(att => 
            att.status === 'ABSENT' || att.status === 'Absent' || att.status === 'absent'
          ).length,
        };
      });
      
      const weeklyData = await Promise.all(weeklyDataPromises);
      
      // Department distribution
      const deptDistribution = {};
      employees.forEach(emp => {
        deptDistribution[emp.department] = (deptDistribution[emp.department] || 0) + 1;
      });
      
      return {
        data: {
          totalEmployees: employees.length,
          presentToday: present,
          absentToday: absent,
          totalDepartments: Object.keys(deptDistribution).length,
          weeklyData,
          departmentDistribution: Object.entries(deptDistribution).map(([name, value]) => ({
            name,
            value,
          })),
        },
      };
    } catch (error) {
      console.error('Error fetching stats:', error);
      // Return default stats on error
      return {
        data: {
          totalEmployees: 0,
          presentToday: 0,
          absentToday: 0,
          totalDepartments: 0,
          weeklyData: [],
          departmentDistribution: [],
        },
      };
    }
  },
};