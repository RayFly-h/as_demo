/**
 * 薪酬管理系统 - 主逻辑
 * 数据存储于 localStorage，纯前端实现
 */

(function () {
    'use strict';

    // ============ 数据存储层 ============
    const STORAGE_KEY_EMPLOYEES = 'salary_system_employees';
    const STORAGE_KEY_SALARIES = 'salary_system_salaries';

    function loadData(key, defaultValue) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : defaultValue;
        } catch (e) {
            return defaultValue;
        }
    }

    function saveData(key, data) {
        localStorage.setItem(key, JSON.stringify(data));
    }

    let employees = loadData(STORAGE_KEY_EMPLOYEES, []);
    let salaryRecords = loadData(STORAGE_KEY_SALARIES, []);

    function persistEmployees() {
        saveData(STORAGE_KEY_EMPLOYEES, employees);
    }

    function persistSalaries() {
        saveData(STORAGE_KEY_SALARIES, salaryRecords);
    }

    // 生成唯一ID
    function generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
    }

    // ============ 工具函数 ============
    function formatCurrency(amount) {
        const num = parseFloat(amount);
        if (isNaN(num)) return '¥0.00';
        return '¥' + num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function formatDate(dateStr) {
        if (!dateStr) return '—';
        const parts = dateStr.split('-');
        return parts[0] + '年' + parseInt(parts[1]) + '月' + parseInt(parts[2]) + '日';
    }

    function formatMonth(monthStr) {
        if (!monthStr) return '—';
        const parts = monthStr.split('-');
        return parts[0] + '年' + parseInt(parts[1]) + '月';
    }

    function getEmployeeById(id) {
        return employees.find(e => e.id === id) || null;
    }

    function getEmployeeNameById(id) {
        const emp = getEmployeeById(id);
        return emp ? emp.name : '已删除员工';
    }

    function getEmployeeDeptById(id) {
        const emp = getEmployeeById(id);
        return emp ? emp.department : '—';
    }

    // ============ Toast 提示 ============
    const toastContainer = document.getElementById('toastContainer');

    function showToast(message, type = 'success') {
        const toast = document.createElement('div');
        toast.className = 'toast ' + type;
        const icons = {
            success: '✓',
            error: '✕',
            warning: '⚠'
        };
        toast.innerHTML = '<span style="font-weight:700;">' + (icons[type] || '•') + '</span> ' + message;
        toastContainer.appendChild(toast);
        setTimeout(() => {
            if (toast.parentNode) {
                toast.remove();
            }
        }, 3100);
    }

    // ============ 模态弹窗管理 ============
    function openModal(modalId) {
        document.getElementById(modalId).classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    function closeModal(modalId) {
        document.getElementById(modalId).classList.remove('active');
        document.body.style.overflow = '';
    }

    function closeAllModals() {
        document.querySelectorAll('.modal-overlay.active').forEach(m => {
            m.classList.remove('active');
        });
        document.body.style.overflow = '';
    }

    // ============ 导航切换 ============
    const navTabs = document.querySelectorAll('.nav-tab');
    const panels = document.querySelectorAll('.panel');

    navTabs.forEach(tab => {
        tab.addEventListener('click', function () {
            const panelId = this.getAttribute('data-panel');
            navTabs.forEach(t => t.classList.remove('active'));
            this.classList.add('active');
            panels.forEach(p => p.classList.remove('active'));
            document.getElementById(panelId).classList.add('active');
            if (panelId === 'queryPanel') {
                populateDepartmentFilter();
                clearQueryResults();
            }
            if (panelId === 'salaryPanel') {
                renderSalaryTable();
            }
            if (panelId === 'employeePanel') {
                renderEmployeeTable();
            }
        });
    });

    // ============ 员工管理 ============
    const employeeTableBody = document.getElementById('employeeTableBody');
    const employeeEmpty = document.getElementById('employeeEmpty');
    const employeeSearch = document.getElementById('employeeSearch');
    const employeeModal = document.getElementById('employeeModal');
    const employeeModalTitle = document.getElementById('employeeModalTitle');
    const confirmModal = document.getElementById('confirmModal');
    const confirmModalTitle = document.getElementById('confirmModalTitle');
    const confirmModalMessage = document.getElementById('confirmModalMessage');

    let editingEmployeeId = null;
    let pendingDeleteEmployeeId = null;
    let confirmCallback = null;

    function getFilteredEmployees() {
        const keyword = employeeSearch.value.trim().toLowerCase();
        if (!keyword) return [...employees];
        return employees.filter(e =>
            e.name.toLowerCase().includes(keyword) ||
            e.department.toLowerCase().includes(keyword)
        );
    }

    function renderEmployeeTable() {
        const filtered = getFilteredEmployees();
        employeeTableBody.innerHTML = '';

        if (filtered.length === 0) {
            document.querySelector('#employeePanel .table-container').style.display = 'none';
            employeeEmpty.style.display = 'flex';
            if (employees.length === 0 && !employeeSearch.value.trim()) {
                employeeEmpty.querySelector('p').textContent = '暂无员工数据';
            } else {
                employeeEmpty.querySelector('p').textContent = '未找到匹配的员工';
            }
        } else {
            document.querySelector('#employeePanel .table-container').style.display = 'block';
            employeeEmpty.style.display = 'none';
            filtered.forEach(emp => {
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td><strong>${escapeHtml(emp.name)}</strong></td>
                    <td>${escapeHtml(emp.department)}</td>
                    <td>${escapeHtml(emp.position || '—')}</td>
                    <td>${formatDate(emp.joinDate)}</td>
                    <td>
                        <div class="action-cell">
                            <button class="btn btn-outline btn-sm btn-edit-employee" data-id="${emp.id}">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                                </svg>
                                编辑
                            </button>
                            <button class="btn btn-danger btn-sm btn-delete-employee" data-id="${emp.id}">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                                </svg>
                                删除
                            </button>
                        </div>
                    </td>
                `;
                employeeTableBody.appendChild(row);
            });

            // 绑定编辑按钮
            employeeTableBody.querySelectorAll('.btn-edit-employee').forEach(btn => {
                btn.addEventListener('click', function () {
                    const id = this.getAttribute('data-id');
                    openEditEmployeeModal(id);
                });
            });

            // 绑定删除按钮
            employeeTableBody.querySelectorAll('.btn-delete-employee').forEach(btn => {
                btn.addEventListener('click', function () {
                    const id = this.getAttribute('data-id');
                    openDeleteConfirm(id);
                });
            });
        }
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function openAddEmployeeModal() {
        editingEmployeeId = null;
        employeeModalTitle.textContent = '新增员工';
        document.getElementById('empName').value = '';
        document.getElementById('empDepartment').value = '';
        document.getElementById('empPosition').value = '';
        document.getElementById('empJoinDate').value = '';
        clearEmployeeFormErrors();
        openModal('employeeModal');
        document.getElementById('empName').focus();
    }

    function openEditEmployeeModal(id) {
        const emp = getEmployeeById(id);
        if (!emp) return;
        editingEmployeeId = id;
        employeeModalTitle.textContent = '编辑员工';
        document.getElementById('empName').value = emp.name;
        document.getElementById('empDepartment').value = emp.department;
        document.getElementById('empPosition').value = emp.position || '';
        document.getElementById('empJoinDate').value = emp.joinDate || '';
        clearEmployeeFormErrors();
        openModal('employeeModal');
    }

    function clearEmployeeFormErrors() {
        document.getElementById('empNameError').textContent = '';
        document.getElementById('empDeptError').textContent = '';
        document.getElementById('empName').classList.remove('error');
        document.getElementById('empDepartment').classList.remove('error');
    }

    function saveEmployee() {
        clearEmployeeFormErrors();
        const name = document.getElementById('empName').value.trim();
        const department = document.getElementById('empDepartment').value.trim();
        const position = document.getElementById('empPosition').value.trim();
        const joinDate = document.getElementById('empJoinDate').value;

        let hasError = false;
        if (!name) {
            document.getElementById('empNameError').textContent = '姓名不能为空';
            document.getElementById('empName').classList.add('error');
            hasError = true;
        }
        if (!department) {
            document.getElementById('empDeptError').textContent = '部门不能为空';
            document.getElementById('empDepartment').classList.add('error');
            hasError = true;
        }
        if (hasError) return;

        if (editingEmployeeId) {
            // 编辑模式
            const emp = getEmployeeById(editingEmployeeId);
            if (emp) {
                const oldName = emp.name;
                emp.name = name;
                emp.department = department;
                emp.position = position;
                emp.joinDate = joinDate;
                // 同步更新薪酬记录中的员工姓名
                if (oldName !== name) {
                    salaryRecords.forEach(sr => {
                        if (sr.employeeId === editingEmployeeId) {
                            sr.employeeName = name;
                        }
                    });
                    persistSalaries();
                }
            }
            showToast('员工信息已更新');
        } else {
            // 新增模式
            const newEmp = {
                id: generateId(),
                name: name,
                department: department,
                position: position,
                joinDate: joinDate
            };
            employees.push(newEmp);
            showToast('员工已添加');
        }

        persistEmployees();
        closeModal('employeeModal');
        renderEmployeeTable();
        populateDepartmentFilter();
    }

    function openDeleteConfirm(id) {
        const emp = getEmployeeById(id);
        if (!emp) return;
        pendingDeleteEmployeeId = id;
        confirmModalTitle.textContent = '确认删除';
        confirmModalMessage.textContent = '确定要删除员工「' + emp.name + '」吗？其历史薪酬记录将保留。';
        confirmCallback = function () {
            executeDeleteEmployee(pendingDeleteEmployeeId);
        };
        openModal('confirmModal');
    }

    function executeDeleteEmployee(id) {
        employees = employees.filter(e => e.id !== id);
        persistEmployees();
        showToast('员工已删除，历史薪酬记录保留');
        renderEmployeeTable();
        populateDepartmentFilter();
        pendingDeleteEmployeeId = null;
        confirmCallback = null;
    }

    // 员工搜索
    employeeSearch.addEventListener('input', function () {
        renderEmployeeTable();
    });

    // 新增员工按钮
    document.getElementById('btnAddEmployee').addEventListener('click', openAddEmployeeModal);

    // 员工弹窗关闭
    document.getElementById('closeEmployeeModal').addEventListener('click', function () {
        closeModal('employeeModal');
    });
    document.getElementById('cancelEmployeeBtn').addEventListener('click', function () {
        closeModal('employeeModal');
    });
    document.getElementById('saveEmployeeBtn').addEventListener('click', saveEmployee);

    // 确认弹窗关闭
    document.getElementById('closeConfirmModal').addEventListener('click', function () {
        closeModal('confirmModal');
        pendingDeleteEmployeeId = null;
        confirmCallback = null;
    });
    document.getElementById('cancelConfirmBtn').addEventListener('click', function () {
        closeModal('confirmModal');
        pendingDeleteEmployeeId = null;
        confirmCallback = null;
    });
    document.getElementById('confirmActionBtn').addEventListener('click', function () {
        if (confirmCallback) {
            confirmCallback();
        }
        closeModal('confirmModal');
    });

    // 点击遮罩关闭弹窗
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', function (e) {
            if (e.target === this) {
                closeModal(this.id);
                if (this.id === 'confirmModal') {
                    pendingDeleteEmployeeId = null;
                    confirmCallback = null;
                }
            }
        });
    });

    // ESC 关闭弹窗
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            closeAllModals();
            pendingDeleteEmployeeId = null;
            confirmCallback = null;
        }
    });

    // 回车提交员工表单
    document.getElementById('employeeModal').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && this.classList.contains('active')) {
            e.preventDefault();
            saveEmployee();
        }
    });

    // ============ 薪酬记录管理 ============
    const salaryTableBody = document.getElementById('salaryTableBody');
    const salaryEmpty = document.getElementById('salaryEmpty');
    const salaryModal = document.getElementById('salaryModal');
    const salaryModalTitle = document.getElementById('salaryModalTitle');

    let editingSalaryId = null;

    function renderSalaryTable() {
        const sorted = [...salaryRecords].sort((a, b) => {
            if (b.yearMonth !== a.yearMonth) return b.yearMonth.localeCompare(a.yearMonth);
            return a.employeeName.localeCompare(b.employeeName);
        });

        salaryTableBody.innerHTML = '';

        if (sorted.length === 0) {
            document.querySelector('#salaryPanel .table-container').style.display = 'none';
            salaryEmpty.style.display = 'flex';
            salaryEmpty.querySelector('p').textContent = '暂无薪酬记录';
        } else {
            document.querySelector('#salaryPanel .table-container').style.display = 'block';
            salaryEmpty.style.display = 'none';
            sorted.forEach(sr => {
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td><strong>${escapeHtml(sr.employeeName)}</strong></td>
                    <td>${escapeHtml(getEmployeeDeptById(sr.employeeId))}</td>
                    <td>${formatMonth(sr.yearMonth)}</td>
                    <td class="amount-cell">${formatCurrency(sr.basicSalary)}</td>
                    <td class="amount-cell">${formatCurrency(sr.allowance)}</td>
                    <td class="amount-cell">${formatCurrency(sr.deduction)}</td>
                    <td>
                        <div class="action-cell">
                            <button class="btn btn-outline btn-sm btn-edit-salary" data-id="${sr.id}">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                                </svg>
                                编辑
                            </button>
                            <button class="btn btn-danger btn-sm btn-delete-salary" data-id="${sr.id}">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                                </svg>
                                删除
                            </button>
                        </div>
                    </td>
                `;
                salaryTableBody.appendChild(row);
            });

            salaryTableBody.querySelectorAll('.btn-edit-salary').forEach(btn => {
                btn.addEventListener('click', function () {
                    const id = this.getAttribute('data-id');
                    openEditSalaryModal(id);
                });
            });

            salaryTableBody.querySelectorAll('.btn-delete-salary').forEach(btn => {
                btn.addEventListener('click', function () {
                    const id = this.getAttribute('data-id');
                    openDeleteSalaryConfirm(id);
                });
            });
        }
    }

    function populateEmployeeSelect() {
        const select = document.getElementById('salaryEmployee');
        select.innerHTML = '<option value="">请选择员工</option>';
        employees.forEach(emp => {
            const option = document.createElement('option');
            option.value = emp.id;
            option.textContent = emp.name + ' (' + emp.department + ')';
            select.appendChild(option);
        });
    }

    function clearSalaryFormErrors() {
        document.getElementById('salaryEmpError').textContent = '';
        document.getElementById('salaryMonthError').textContent = '';
        document.getElementById('salaryBasicError').textContent = '';
        document.getElementById('salaryEmployee').classList.remove('error');
        document.getElementById('salaryMonth').classList.remove('error');
        document.getElementById('salaryBasic').classList.remove('error');
    }

    function openAddSalaryModal() {
        if (employees.length === 0) {
            showToast('请先添加员工', 'warning');
            return;
        }
        editingSalaryId = null;
        salaryModalTitle.textContent = '录入薪酬';
        populateEmployeeSelect();
        document.getElementById('salaryMonth').value = '';
        document.getElementById('salaryBasic').value = '';
        document.getElementById('salaryAllowance').value = '0';
        document.getElementById('salaryDeduction').value = '0';
        clearSalaryFormErrors();
        openModal('salaryModal');
    }

    function openEditSalaryModal(id) {
        const sr = salaryRecords.find(r => r.id === id);
        if (!sr) return;
        editingSalaryId = id;
        salaryModalTitle.textContent = '编辑薪酬记录';
        populateEmployeeSelect();
        document.getElementById('salaryEmployee').value = sr.employeeId;
        document.getElementById('salaryMonth').value = sr.yearMonth;
        document.getElementById('salaryBasic').value = sr.basicSalary;
        document.getElementById('salaryAllowance').value = sr.allowance;
        document.getElementById('salaryDeduction').value = sr.deduction;
        clearSalaryFormErrors();
        openModal('salaryModal');
    }

    function openDeleteSalaryConfirm(id) {
        const sr = salaryRecords.find(r => r.id === id);
        if (!sr) return;
        confirmModalTitle.textContent = '确认删除';
        confirmModalMessage.textContent = '确定要删除「' + sr.employeeName + '」的 ' + formatMonth(sr.yearMonth) + ' 薪酬记录吗？';
        confirmCallback = function () {
            salaryRecords = salaryRecords.filter(r => r.id !== id);
            persistSalaries();
            showToast('薪酬记录已删除');
            renderSalaryTable();
        };
        openModal('confirmModal');
    }

    function saveSalary() {
        clearSalaryFormErrors();
        const employeeId = document.getElementById('salaryEmployee').value;
        const yearMonth = document.getElementById('salaryMonth').value;
        const basicSalaryStr = document.getElementById('salaryBasic').value.trim();
        const allowanceStr = document.getElementById('salaryAllowance').value.trim();
        const deductionStr = document.getElementById('salaryDeduction').value.trim();

        let hasError = false;

        if (!employeeId) {
            document.getElementById('salaryEmpError').textContent = '请选择员工';
            document.getElementById('salaryEmployee').classList.add('error');
            hasError = true;
        }
        if (!yearMonth) {
            document.getElementById('salaryMonthError').textContent = '请选择月份';
            document.getElementById('salaryMonth').classList.add('error');
            hasError = true;
        }
        if (!basicSalaryStr) {
            document.getElementById('salaryBasicError').textContent = '基本工资不能为空';
            document.getElementById('salaryBasic').classList.add('error');
            hasError = true;
        }
        if (hasError) return;

        const basicSalary = parseFloat(basicSalaryStr);
        const allowance = allowanceStr ? parseFloat(allowanceStr) : 0;
        const deduction = deductionStr ? parseFloat(deductionStr) : 0;

        if (isNaN(basicSalary) || basicSalary < 0) {
            document.getElementById('salaryBasicError').textContent = '请输入有效的基本工资金额';
            document.getElementById('salaryBasic').classList.add('error');
            return;
        }

        // 检查同一员工同一月份是否重复
        const existingDuplicate = salaryRecords.find(r =>
            r.employeeId === employeeId &&
            r.yearMonth === yearMonth &&
            r.id !== editingSalaryId
        );
        if (existingDuplicate) {
            document.getElementById('salaryMonthError').textContent = '该月记录已存在';
            document.getElementById('salaryMonth').classList.add('error');
            showToast('该员工在此月份已有薪酬记录，不能重复录入', 'error');
            return;
        }

        const emp = getEmployeeById(employeeId);
        const employeeName = emp ? emp.name : '未知员工';

        if (editingSalaryId) {
            const sr = salaryRecords.find(r => r.id === editingSalaryId);
            if (sr) {
                sr.employeeId = employeeId;
                sr.employeeName = employeeName;
                sr.yearMonth = yearMonth;
                sr.basicSalary = basicSalary;
                sr.allowance = allowance;
                sr.deduction = deduction;
            }
            showToast('薪酬记录已更新');
        } else {
            const newRecord = {
                id: generateId(),
                employeeId: employeeId,
                employeeName: employeeName,
                yearMonth: yearMonth,
                basicSalary: basicSalary,
                allowance: allowance,
                deduction: deduction
            };
            salaryRecords.push(newRecord);
            showToast('薪酬记录已录入');
        }

        persistSalaries();
        closeModal('salaryModal');
        renderSalaryTable();
    }

    // 录入薪酬按钮
    document.getElementById('btnAddSalary').addEventListener('click', openAddSalaryModal);

    // 薪酬弹窗关闭
    document.getElementById('closeSalaryModal').addEventListener('click', function () {
        closeModal('salaryModal');
    });
    document.getElementById('cancelSalaryBtn').addEventListener('click', function () {
        closeModal('salaryModal');
    });
    document.getElementById('saveSalaryBtn').addEventListener('click', saveSalary);

    // 回车提交薪酬表单
    document.getElementById('salaryModal').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && this.classList.contains('active')) {
            e.preventDefault();
            saveSalary();
        }
    });

    // ============ 查询汇总面板 ============
    const queryResultBody = document.getElementById('queryResultBody');
    const queryEmpty = document.getElementById('queryEmpty');
    const queryEmptyText = document.getElementById('queryEmptyText');
    const summaryBar = document.getElementById('summaryBar');
    const exportBar = document.getElementById('exportBar');
    const resultCount = document.getElementById('resultCount');
    const btnExport = document.getElementById('btnExport');

    let currentQueryResults = [];

    function populateDepartmentFilter() {
        const select = document.getElementById('queryDepartment');
        const currentValue = select.value;
        const deptSet = new Set();
        employees.forEach(e => deptSet.add(e.department));
        // 也从薪酬记录中收集部门
        salaryRecords.forEach(sr => {
            const emp = getEmployeeById(sr.employeeId);
            if (emp) deptSet.add(emp.department);
        });
        select.innerHTML = '<option value="">全部部门</option>';
        Array.from(deptSet).sort().forEach(dept => {
            const option = document.createElement('option');
            option.value = dept;
            option.textContent = dept;
            select.appendChild(option);
        });
        if (currentValue && deptSet.has(currentValue)) {
            select.value = currentValue;
        }
    }

    function performQuery() {
        const nameFilter = document.getElementById('queryEmployeeName').value.trim().toLowerCase();
        const deptFilter = document.getElementById('queryDepartment').value;
        const monthFrom = document.getElementById('queryMonthFrom').value;
        const monthTo = document.getElementById('queryMonthTo').value;

        let results = [...salaryRecords];

        if (nameFilter) {
            results = results.filter(r => r.employeeName.toLowerCase().includes(nameFilter));
        }

        if (deptFilter) {
            results = results.filter(r => {
                const emp = getEmployeeById(r.employeeId);
                return emp && emp.department === deptFilter;
            });
        }

        if (monthFrom) {
            results = results.filter(r => r.yearMonth >= monthFrom);
        }
        if (monthTo) {
            results = results.filter(r => r.yearMonth <= monthTo);
        }

        // 排序
        results.sort((a, b) => {
            if (b.yearMonth !== a.yearMonth) return b.yearMonth.localeCompare(a.yearMonth);
            return a.employeeName.localeCompare(b.employeeName);
        });

        currentQueryResults = results;
        renderQueryResults(results);
        updateSummary(results, deptFilter);
        updateExportBar(results);
    }

    function renderQueryResults(results) {
        queryResultBody.innerHTML = '';

        if (results.length === 0) {
            document.querySelector('#queryPanel .table-container').style.display = 'none';
            queryEmpty.style.display = 'flex';
            const hasAnyFilter = document.getElementById('queryEmployeeName').value.trim() ||
                document.getElementById('queryDepartment').value ||
                document.getElementById('queryMonthFrom').value ||
                document.getElementById('queryMonthTo').value;
            queryEmptyText.textContent = hasAnyFilter ? '未找到相关薪酬记录' : '请设置筛选条件后点击搜索';
        } else {
            document.querySelector('#queryPanel .table-container').style.display = 'block';
            queryEmpty.style.display = 'none';
            results.forEach(sr => {
                const row = document.createElement('tr');
                row.innerHTML = `
                    <td><strong>${escapeHtml(sr.employeeName)}</strong></td>
                    <td>${escapeHtml(getEmployeeDeptById(sr.employeeId))}</td>
                    <td>${formatMonth(sr.yearMonth)}</td>
                    <td class="amount-cell">${formatCurrency(sr.basicSalary)}</td>
                    <td class="amount-cell">${formatCurrency(sr.allowance)}</td>
                    <td class="amount-cell">${formatCurrency(sr.deduction)}</td>
                `;
                queryResultBody.appendChild(row);
            });
        }
    }

    function updateSummary(results, deptFilter) {
        if (results.length === 0) {
            summaryBar.style.display = 'none';
            return;
        }
        summaryBar.style.display = 'flex';
        const totalBasic = results.reduce((sum, r) => sum + (parseFloat(r.basicSalary) || 0), 0);
        const totalAllowance = results.reduce((sum, r) => sum + (parseFloat(r.allowance) || 0), 0);
        const totalDeduction = results.reduce((sum, r) => sum + (parseFloat(r.deduction) || 0), 0);
        const totalNet = totalBasic + totalAllowance - totalDeduction;

        document.getElementById('sumBasic').textContent = formatCurrency(totalBasic);
        document.getElementById('sumAllowance').textContent = formatCurrency(totalAllowance);
        document.getElementById('sumDeduction').textContent = formatCurrency(totalDeduction);
        document.getElementById('sumNet').textContent = formatCurrency(totalNet);

        // 更新汇总标签
        const summaryLabels = summaryBar.querySelectorAll('.summary-label');
        if (deptFilter && summaryLabels.length > 0) {
            // 可选：在汇总中体现部门信息
        }
    }

    function updateExportBar(results) {
        if (results.length === 0) {
            exportBar.style.display = 'none';
            btnExport.disabled = true;
        } else {
            exportBar.style.display = 'flex';
            resultCount.textContent = '共 ' + results.length + ' 条记录';
            btnExport.disabled = false;
        }
    }

    function clearQueryResults() {
        currentQueryResults = [];
        queryResultBody.innerHTML = '';
        document.querySelector('#queryPanel .table-container').style.display = 'none';
        queryEmpty.style.display = 'flex';
        queryEmptyText.textContent = '请设置筛选条件后点击搜索';
        summaryBar.style.display = 'none';
        exportBar.style.display = 'none';
        btnExport.disabled = true;
    }

    function exportToExcel() {
        if (currentQueryResults.length === 0) {
            showToast('没有可导出的数据', 'warning');
            return;
        }

        // 构建CSV内容（UTF-8 BOM确保Excel正确识别中文）
        const BOM = '\uFEFF';
        const headers = ['员工姓名', '部门', '月份', '基本工资', '津贴', '扣款'];
        let csvContent = BOM + headers.join(',') + '\n';

        currentQueryResults.forEach(sr => {
            const row = [
                '"' + sr.employeeName.replace(/"/g, '""') + '"',
                '"' + getEmployeeDeptById(sr.employeeId).replace(/"/g, '""') + '"',
                '"' + sr.yearMonth + '"',
                (parseFloat(sr.basicSalary) || 0).toFixed(2),
                (parseFloat(sr.allowance) || 0).toFixed(2),
                (parseFloat(sr.deduction) || 0).toFixed(2)
            ];
            csvContent += row.join(',') + '\n';
        });

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const now = new Date();
        const dateStr = now.getFullYear() +
            String(now.getMonth() + 1).padStart(2, '0') +
            String(now.getDate()).padStart(2, '0');
        link.setAttribute('href', url);
        link.setAttribute('download', '薪酬数据导出_' + dateStr + '.csv');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        showToast('数据已导出');
    }

    // 查询按钮
    document.getElementById('btnSearch').addEventListener('click', performQuery);

    // 清除筛选按钮
    document.getElementById('btnClearFilter').addEventListener('click', function () {
        document.getElementById('queryEmployeeName').value = '';
        document.getElementById('queryDepartment').value = '';
        document.getElementById('queryMonthFrom').value = '';
        document.getElementById('queryMonthTo').value = '';
        clearQueryResults();
    });

    // 导出按钮
    btnExport.addEventListener('click', function () {
        if (currentQueryResults.length === 0) {
            showToast('没有可导出的数据', 'warning');
        } else {
            exportToExcel();
        }
    });

    // 查询面板回车搜索
    document.getElementById('queryPanel').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
            e.preventDefault();
            performQuery();
        }
    });

    // 筛选条件变化时清除旧结果（需点击搜索才执行查询）
    // 保持当前设计：点击搜索按钮才执行查询

    // ============ 初始化 ============
    function init() {
        renderEmployeeTable();
        renderSalaryTable();
        populateDepartmentFilter();
        clearQueryResults();

        // 如果没有示例数据，添加一些初始数据便于演示
        if (employees.length === 0) {
            const sampleEmployees = [
                { id: generateId(), name: '张伟', department: '技术部', position: '高级工程师', joinDate: '2022-03-15' },
                { id: generateId(), name: '李娜', department: '市场部', position: '市场经理', joinDate: '2023-01-10' },
                { id: generateId(), name: '王磊', department: '技术部', position: '初级工程师', joinDate: '2023-07-01' },
                { id: generateId(), name: '陈静', department: '人事部', position: '人事主管', joinDate: '2021-11-20' },
                { id: generateId(), name: '赵明', department: '财务部', position: '财务专员', joinDate: '2022-06-05' }
            ];
            employees = sampleEmployees;
            persistEmployees();

            const sampleSalaries = [
                { id: generateId(), employeeId: sampleEmployees[0].id, employeeName: '张伟', yearMonth: '2024-01', basicSalary: 25000, allowance: 3000, deduction: 800 },
                { id: generateId(), employeeId: sampleEmployees[0].id, employeeName: '张伟', yearMonth: '2024-02', basicSalary: 25000, allowance: 3500, deduction: 600 },
                { id: generateId(), employeeId: sampleEmployees[0].id, employeeName: '张伟', yearMonth: '2024-03', basicSalary: 26000, allowance: 3000, deduction: 750 },
                { id: generateId(), employeeId: sampleEmployees[1].id, employeeName: '李娜', yearMonth: '2024-01', basicSalary: 20000, allowance: 2000, deduction: 500 },
                { id: generateId(), employeeId: sampleEmployees[1].id, employeeName: '李娜', yearMonth: '2024-02', basicSalary: 20000, allowance: 2500, deduction: 400 },
                { id: generateId(), employeeId: sampleEmployees[1].id, employeeName: '李娜', yearMonth: '2024-03', basicSalary: 21000, allowance: 2000, deduction: 550 },
                { id: generateId(), employeeId: sampleEmployees[2].id, employeeName: '王磊', yearMonth: '2024-01', basicSalary: 12000, allowance: 1500, deduction: 300 },
                { id: generateId(), employeeId: sampleEmployees[2].id, employeeName: '王磊', yearMonth: '2024-02', basicSalary: 12000, allowance: 1500, deduction: 350 },
                { id: generateId(), employeeId: sampleEmployees[2].id, employeeName: '王磊', yearMonth: '2024-03', basicSalary: 12500, allowance: 1800, deduction: 300 },
                { id: generateId(), employeeId: sampleEmployees[3].id, employeeName: '陈静', yearMonth: '2024-01', basicSalary: 18000, allowance: 2000, deduction: 450 },
                { id: generateId(), employeeId: sampleEmployees[3].id, employeeName: '陈静', yearMonth: '2024-02', basicSalary: 18000, allowance: 2200, deduction: 400 },
                { id: generateId(), employeeId: sampleEmployees[4].id, employeeName: '赵明', yearMonth: '2024-01', basicSalary: 16000, allowance: 1800, deduction: 350 },
            ];
            salaryRecords = sampleSalaries;
            persistSalaries();

            renderEmployeeTable();
            renderSalaryTable();
            populateDepartmentFilter();
        }
    }

    init();

    console.log('薪酬管理系统已就绪');
    console.log('员工数量:', employees.length);
    console.log('薪酬记录数量:', salaryRecords.length);

})();